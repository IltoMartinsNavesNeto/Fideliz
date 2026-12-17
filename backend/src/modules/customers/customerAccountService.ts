import type { ObjectId } from 'mongodb';
import { z } from 'zod';
import { collections } from '../../infra/database/collections.js';
import { notFound } from '../../shared/errors/appError.js';
import { decryptField } from '../../shared/security/cryptoUtils.js';
import { personNameSchema } from '../../shared/validation/commonSchemas.js';
import { recordAudit } from '../audit/auditLogger.js';
import { buildPublicProfile, revokeAllSessions } from '../auth/authService.js';

export const updateAccountSchema = z
  .object({ name: personNameSchema.optional(), marketingOptIn: z.boolean().optional() })
  .strict();

export async function updateCustomerAccount(customerId: ObjectId, input: z.infer<typeof updateAccountSchema>) {
  const customer = await collections.users().findOneAndUpdate(
    { _id: customerId, deletedAt: { $exists: false } },
    { $set: { ...input, updatedAt: new Date() } },
    { returnDocument: 'after', ignoreUndefined: true },
  );
  if (!customer) throw notFound('Conta');
  return buildPublicProfile(customer);
}

/** LGPD: portabilidade — o titular baixa tudo o que temos sobre ele. */
export async function exportCustomerData(customerId: ObjectId) {
  const customer = await collections.users().findOne({ _id: customerId, deletedAt: { $exists: false } });
  if (!customer) throw notFound('Conta');

  const [cards, transactions, redemptions] = await Promise.all([
    collections.loyaltyCards().find({ customerId }).toArray(),
    collections.stampTransactions().find({ customerId }, { projection: { idempotencyKey: 0, apiKeyId: 0, performedBy: 0 } }).toArray(),
    collections.redemptions().find({ customerId }).toArray(),
  ]);
  const decryptIfPresent = (value?: string) => (value ? decryptField(value) : undefined);

  return {
    exportedAt: new Date().toISOString(),
    profile: {
      name: customer.name,
      email: customer.email,
      customerCode: customer.customerCode,
      document: decryptIfPresent(customer.documentEncrypted),
      phone: decryptIfPresent(customer.phoneEncrypted),
      birthDate: decryptIfPresent(customer.birthDateEncrypted),
      marketingOptIn: customer.marketingOptIn,
      createdAt: customer.createdAt,
    },
    loyaltyCards: cards,
    stampTransactions: transactions,
    redemptions,
  };
}

/**
 * LGPD: exclusão. Apagamos/anonimizamos os dados pessoais; o extrato fica só com o id
 * pseudônimo, porque a empresa precisa dele para conferir o próprio caixa.
 */
export async function deleteCustomerAccount(customerId: ObjectId): Promise<void> {
  const now = new Date();
  await collections.users().updateOne(
    { _id: customerId },
    {
      $set: {
        name: 'Conta excluída',
        email: `deleted-${customerId.toHexString()}@fideliz.invalid`,
        passwordHash: 'deleted',
        marketingOptIn: false,
        deletedAt: now,
        updatedAt: now,
      },
      $unset: {
        customerCode: '',
        documentHash: '',
        documentEncrypted: '',
        phoneEncrypted: '',
        birthDateEncrypted: '',
        birthMonthDay: '',
      },
    },
  );
  await Promise.all([
    revokeAllSessions(customerId),
    collections.notifications().deleteMany({ userId: customerId }),
    collections.redemptions().updateMany({ customerId, status: 'pending' }, { $set: { status: 'cancelled' } }),
  ]);
  recordAudit({ actorType: 'user', actorId: customerId, action: 'customer.accountDeleted' });
}
