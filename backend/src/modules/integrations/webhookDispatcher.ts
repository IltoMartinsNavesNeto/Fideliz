import { randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { ObjectId } from 'mongodb';
import { isProduction } from '../../config/env.js';
import { collections } from '../../infra/database/collections.js';
import { badRequest } from '../../shared/errors/appError.js';
import { decryptField, hmacSha256Hex } from '../../shared/security/cryptoUtils.js';

export type WebhookEventType = 'ping' | 'stamps.earned' | 'reward.unlocked' | 'redemption.confirmed' | 'purchase.reversed';

const maxDeliveryAttempts = 3;
const deliveryTimeoutMilliseconds = 5000;

function isPrivateIpv4(address: string): boolean {
  const [first = 0, second = 0] = address.split('.').map(Number);
  return (
    first === 10 ||
    first === 127 ||
    first === 0 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 100 && second >= 64 && second <= 127)
  );
}

function isPrivateAddress(address: string): boolean {
  if (isIP(address) === 4) return isPrivateIpv4(address);
  const normalized = address.toLowerCase();
  if (normalized.startsWith('::ffff:')) return isPrivateIpv4(normalized.slice(7));
  return normalized === '::1' || normalized === '::' || /^f[cd]/.test(normalized) || /^fe[89ab]/.test(normalized);
}

/** Proteção contra SSRF: em produção o webhook só pode apontar para HTTPS público. */
export async function assertSafeWebhookUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw badRequest('invalidWebhookUrl', 'URL de webhook inválida.');
  }
  if (!isProduction) return url;

  if (url.protocol !== 'https:') throw badRequest('invalidWebhookUrl', 'O webhook precisa usar HTTPS.');
  const resolvedAddresses = await lookup(url.hostname, { all: true }).catch(() => []);
  if (resolvedAddresses.length === 0 || resolvedAddresses.some(({ address }) => isPrivateAddress(address))) {
    throw badRequest('invalidWebhookUrl', 'O webhook precisa apontar para um endereço público.');
  }
  return url;
}

const sleep = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function deliverWebhook(companyId: ObjectId, eventType: WebhookEventType, data: Record<string, unknown>): Promise<boolean> {
  const company = await collections
    .companies()
    .findOne({ _id: companyId }, { projection: { webhookUrl: 1, webhookSecretEncrypted: 1 } });
  if (!company?.webhookUrl || !company.webhookSecretEncrypted) return false;

  const url = await assertSafeWebhookUrl(company.webhookUrl);
  const webhookSecret = decryptField(company.webhookSecretEncrypted);
  const body = JSON.stringify({ eventId: randomUUID(), eventType, occurredAt: new Date().toISOString(), data });
  const timestamp = Math.floor(Date.now() / 1000).toString();

  for (let attempt = 1; attempt <= maxDeliveryAttempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(deliveryTimeoutMilliseconds),
        headers: {
          'content-type': 'application/json',
          'user-agent': 'Fideliz-Webhooks/1.0',
          'x-fideliz-event': eventType,
          'x-fideliz-timestamp': timestamp,
          'x-fideliz-signature': hmacSha256Hex(webhookSecret, `${timestamp}.${body}`),
        },
        body,
      });
      if (response.ok) return true;
    } catch {
      // tenta novamente abaixo
    }
    if (attempt < maxDeliveryAttempts) await sleep(attempt * 2000);
  }
  return false;
}

/** Dispara sem travar a resposta da API. */
export function dispatchWebhook(companyId: ObjectId, eventType: WebhookEventType, data: Record<string, unknown>): void {
  void deliverWebhook(companyId, eventType, data).catch(() => false);
}

export const sendWebhookTest = (companyId: ObjectId) =>
  deliverWebhook(companyId, 'ping', { message: 'Webhook do Fideliz configurado com sucesso.' });
