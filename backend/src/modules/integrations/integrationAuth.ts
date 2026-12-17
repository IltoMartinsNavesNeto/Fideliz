import type { FastifyRequest } from 'fastify';
import type { ObjectId } from 'mongodb';
import { z } from 'zod';
import { collections, type ApiScope } from '../../infra/database/collections.js';
import { forbidden, unauthorized } from '../../shared/errors/appError.js';
import { decryptField, hmacSha256Hex, safeCompare } from '../../shared/security/cryptoUtils.js';

const maxClockSkewSeconds = 300;
const lastUsedUpdateIntervalMilliseconds = 5 * 60_000;

declare module 'fastify' {
  interface FastifyRequest {
    rawBody?: string;
    integration?: { companyId: ObjectId; apiKeyId: ObjectId };
  }
}

const signatureHeadersSchema = z.object({
  'x-fideliz-key-id': z.string().min(10).max(64),
  'x-fideliz-timestamp': z.string().regex(/^\d{10}$/),
  'x-fideliz-signature': z.string().regex(/^[a-f\d]{64}$/i),
});

/** Mensagem assinada: "<timestamp>.<MÉTODO>.<caminho com query>.<corpo bruto>". */
export const buildSignedPayload = (timestamp: string, method: string, path: string, rawBody: string) =>
  `${timestamp}.${method.toUpperCase()}.${path}.${rawBody}`;

export function requireIntegration(requiredScope: ApiScope) {
  return async (request: FastifyRequest): Promise<void> => {
    const parsedHeaders = signatureHeadersSchema.safeParse(request.headers);
    if (!parsedHeaders.success) throw unauthorized('Cabeçalhos de assinatura ausentes ou inválidos.');

    const keyId = parsedHeaders.data['x-fideliz-key-id'];
    const timestamp = parsedHeaders.data['x-fideliz-timestamp'];
    const signature = parsedHeaders.data['x-fideliz-signature'].toLowerCase();

    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > maxClockSkewSeconds) {
      throw unauthorized('Timestamp fora da janela de 5 minutos. Confira o relógio do servidor.');
    }

    const apiKey = await collections.apiKeys().findOne({ keyId, revokedAt: { $exists: false } });
    if (!apiKey) throw unauthorized('Chave de API inválida ou revogada.');

    const expectedSignature = hmacSha256Hex(
      decryptField(apiKey.secretEncrypted),
      buildSignedPayload(timestamp, request.method, request.url, request.rawBody ?? ''),
    );
    if (!safeCompare(expectedSignature, signature)) throw unauthorized('Assinatura inválida.');
    if (!apiKey.scopes.includes(requiredScope)) throw forbidden('Esta chave não tem permissão para essa operação.');

    const company = await collections.companies().findOne({ _id: apiKey.companyId }, { projection: { status: 1 } });
    if (company?.status !== 'active') throw forbidden('Empresa suspensa.');

    request.integration = { companyId: apiKey.companyId, apiKeyId: apiKey._id };

    const shouldTouchLastUsed = !apiKey.lastUsedAt || Date.now() - apiKey.lastUsedAt.getTime() > lastUsedUpdateIntervalMilliseconds;
    if (shouldTouchLastUsed) {
      void collections.apiKeys().updateOne({ _id: apiKey._id }, { $set: { lastUsedAt: new Date() } }).catch(() => undefined);
    }
  };
}

export function getIntegrationContext(request: FastifyRequest) {
  if (!request.integration) throw unauthorized();
  return request.integration;
}
