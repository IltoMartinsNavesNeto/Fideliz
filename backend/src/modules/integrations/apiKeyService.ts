import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { collections, type ApiKeyDocument } from '../../infra/database/collections.js';
import { badRequest, notFound } from '../../shared/errors/appError.js';
import type { BusinessContext } from '../../shared/http/authGuard.js';
import { encryptField, generateRandomToken } from '../../shared/security/cryptoUtils.js';
import { recordAudit } from '../audit/auditLogger.js';

const maxActiveKeysPerCompany = 10;

export const createApiKeySchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    scopes: z.array(z.enum(['purchases:write', 'balances:read'])).min(1).default(['purchases:write', 'balances:read']),
  })
  .strict();

const toApiKeyView = (apiKey: ApiKeyDocument) => ({
  apiKeyId: apiKey._id.toHexString(),
  name: apiKey.name,
  keyId: apiKey.keyId,
  scopes: apiKey.scopes,
  lastUsedAt: apiKey.lastUsedAt,
  revokedAt: apiKey.revokedAt,
  createdAt: apiKey.createdAt,
});

export async function listApiKeys(companyId: ObjectId) {
  const apiKeys = await collections.apiKeys().find({ companyId }).sort({ createdAt: -1 }).limit(50).toArray();
  return apiKeys.map(toApiKeyView);
}

/** O segredo aparece UMA única vez. Guardamos criptografado só para validar a assinatura HMAC. */
export async function createApiKey(context: BusinessContext, input: z.infer<typeof createApiKeySchema>) {
  const activeKeys = await collections.apiKeys().countDocuments({ companyId: context.companyId, revokedAt: { $exists: false } });
  if (activeKeys >= maxActiveKeysPerCompany) throw badRequest('tooManyApiKeys', 'Revogue uma chave antiga antes de criar outra.');

  const signingSecret = `fdz_sk_${generateRandomToken(32)}`;
  const apiKey: ApiKeyDocument = {
    _id: new ObjectId(),
    companyId: context.companyId,
    name: input.name,
    keyId: `fdz_key_${generateRandomToken(12)}`,
    secretEncrypted: encryptField(signingSecret),
    scopes: [...new Set(input.scopes)],
    createdBy: context.userId,
    createdAt: new Date(),
  };
  await collections.apiKeys().insertOne(apiKey);
  recordAudit({ companyId: context.companyId, actorType: 'user', actorId: context.userId, action: 'apiKey.created', targetId: apiKey._id });
  return { ...toApiKeyView(apiKey), signingSecret };
}

export async function revokeApiKey(context: BusinessContext, apiKeyId: ObjectId): Promise<void> {
  const result = await collections.apiKeys().updateOne(
    { _id: apiKeyId, companyId: context.companyId, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date() } },
  );
  if (result.matchedCount === 0) throw notFound('Chave de API');
  recordAudit({ companyId: context.companyId, actorType: 'user', actorId: context.userId, action: 'apiKey.revoked', targetId: apiKeyId });
}
