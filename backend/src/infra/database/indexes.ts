import type { Document } from 'mongodb';
import { getDatabase } from './mongoClient.js';
import { collections } from './collections.js';

const integerType = { bsonType: ['int', 'long'] };

const validators: Record<string, Document> = {
  users: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['accountType', 'name', 'email', 'passwordHash', 'createdAt'],
      properties: {
        accountType: { enum: ['customer', 'business'] },
        email: { bsonType: 'string', maxLength: 254 },
        businessRole: { enum: ['owner', 'manager', 'cashier'] },
      },
    },
  },
  loyaltyCards: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['companyId', 'programId', 'customerId', 'stampsBalance', 'lifetimeStamps'],
      properties: {
        stampsBalance: { ...integerType, minimum: 0 },
        lifetimeStamps: { ...integerType, minimum: 0 },
      },
    },
  },
  stampTransactions: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['companyId', 'cardId', 'customerId', 'transactionType', 'quantity', 'source', 'idempotencyKey', 'createdAt'],
      properties: {
        transactionType: { enum: ['earn', 'bonus', 'redeem', 'reversal', 'expire'] },
        quantity: integerType,
      },
    },
  },
};

async function ensureValidator(name: string, validator: Document): Promise<void> {
  const database = getDatabase();
  const alreadyExists = await database.listCollections({ name }, { nameOnly: true }).hasNext();
  const options = { validator, validationLevel: 'strict', validationAction: 'error' } as const;
  if (alreadyExists) await database.command({ collMod: name, ...options });
  else await database.createCollection(name, options);
}

/** Idempotente: pode rodar em todo boot. */
export async function ensureDatabaseStructure(): Promise<void> {
  for (const [name, validator] of Object.entries(validators)) await ensureValidator(name, validator);

  await Promise.all([
    collections.users().createIndexes([
      { key: { email: 1, accountType: 1 }, unique: true, name: 'uniqueEmailPerAccountType' },
      {
        key: { documentHash: 1 },
        unique: true,
        name: 'uniqueCustomerDocument',
        partialFilterExpression: { accountType: 'customer', documentHash: { $exists: true } },
      },
      { key: { customerCode: 1 }, unique: true, name: 'uniqueCustomerCode', partialFilterExpression: { customerCode: { $exists: true } } },
      { key: { birthMonthDay: 1 }, name: 'birthdayLookup', partialFilterExpression: { birthMonthDay: { $exists: true } } },
      { key: { companyId: 1, businessRole: 1 }, name: 'companyTeam', partialFilterExpression: { companyId: { $exists: true } } },
    ]),
    collections.companies().createIndexes([
      { key: { slug: 1 }, unique: true, name: 'uniqueSlug' },
      { key: { documentHash: 1 }, unique: true, name: 'uniqueCompanyDocument' },
      { key: { status: 1, name: 1 }, name: 'discoverByName' },
    ]),
    collections.loyaltyPrograms().createIndexes([{ key: { companyId: 1, status: 1 }, name: 'programsByCompany' }]),
    collections.loyaltyCards().createIndexes([
      { key: { customerId: 1, programId: 1 }, unique: true, name: 'oneCardPerProgram' },
      { key: { companyId: 1, updatedAt: -1 }, name: 'cardsByCompanyRecent' },
      { key: { programId: 1, lastStampAt: 1 }, name: 'cardsForExpiration' },
    ]),
    collections.stampTransactions().createIndexes([
      { key: { companyId: 1, idempotencyKey: 1 }, unique: true, name: 'uniqueIdempotencyKey' },
      { key: { cardId: 1, createdAt: -1 }, name: 'statementByCard' },
      { key: { companyId: 1, externalPurchaseId: 1 }, name: 'byExternalPurchase', partialFilterExpression: { externalPurchaseId: { $exists: true } } },
      { key: { companyId: 1, createdAt: -1 }, name: 'activityByCompany' },
      { key: { customerId: 1, companyId: 1, createdAt: -1 }, name: 'recentStampsByCustomer' },
    ]),
    collections.redemptions().createIndexes([
      { key: { companyId: 1, code: 1 }, unique: true, name: 'uniqueCodePerCompany' },
      { key: { cardId: 1, status: 1 }, name: 'redemptionsByCard' },
      { key: { status: 1, expiresAt: 1 }, name: 'pendingToExpire' },
    ]),
    collections.campaigns().createIndexes([
      { key: { companyId: 1, status: 1, startsAt: 1 }, name: 'activeCampaignsByCompany' },
      { key: { campaignType: 1, status: 1 }, name: 'campaignsByType' },
    ]),
    collections.apiKeys().createIndexes([
      { key: { keyId: 1 }, unique: true, name: 'uniqueKeyId' },
      { key: { companyId: 1, createdAt: -1 }, name: 'keysByCompany' },
    ]),
    collections.refreshSessions().createIndexes([
      { key: { tokenHash: 1 }, unique: true, name: 'uniqueTokenHash' },
      { key: { familyId: 1 }, name: 'sessionFamily' },
      { key: { userId: 1 }, name: 'sessionsByUser' },
      { key: { expiresAt: 1 }, expireAfterSeconds: 0, name: 'ttlExpiredSessions' },
    ]),
    collections.usedQrTokens().createIndexes([{ key: { expiresAt: 1 }, expireAfterSeconds: 0, name: 'ttlUsedQrTokens' }]),
    collections.notifications().createIndexes([
      { key: { userId: 1, createdAt: -1 }, name: 'notificationsByUser' },
      { key: { createdAt: 1 }, expireAfterSeconds: 60 * 60 * 24 * 180, name: 'ttlOldNotifications' },
    ]),
    collections.auditLogs().createIndexes([
      { key: { companyId: 1, createdAt: -1 }, name: 'auditByCompany' },
      { key: { createdAt: 1 }, expireAfterSeconds: 60 * 60 * 24 * 365, name: 'ttlAuditOneYear' },
    ]),
  ]);
}
