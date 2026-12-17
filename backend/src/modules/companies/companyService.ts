import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { collections, type UserDocument } from '../../infra/database/collections.js';
import { badRequest, conflict, notFound } from '../../shared/errors/appError.js';
import type { BusinessContext } from '../../shared/http/authGuard.js';
import { getFirstName, maskEmail } from '../../shared/privacy/dataMasking.js';
import { encryptField, generateRandomToken } from '../../shared/security/cryptoUtils.js';
import { hashPassword } from '../../shared/security/passwordHasher.js';
import { verifyQrToken } from '../../shared/security/tokenService.js';
import { emailSchema, moneyCentsSchema, passwordSchema, personNameSchema } from '../../shared/validation/commonSchemas.js';
import { recordAudit } from '../audit/auditLogger.js';
import { assertSafeWebhookUrl, sendWebhookTest } from '../integrations/webhookDispatcher.js';
import { earnStampsForPurchase, isDuplicateKeyError } from '../loyalty/stampService.js';

const minimumSecondsBetweenStamps = 60;

export const companyProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    category: z.string().trim().max(40).optional(),
    city: z.string().trim().max(60).optional(),
    brandColor: z.string().regex(/^#[0-9a-f]{6}$/i, 'Use uma cor no formato #RRGGBB.').optional(),
  })
  .strict();

export const giveStampsSchema = z
  .object({
    qrToken: z.string().min(20).max(1000).optional(),
    customerCode: z.string().trim().toUpperCase().regex(/^FDZ[A-Z2-9]{6}$/, 'Código do cliente inválido.').optional(),
    purchaseAmountCents: moneyCentsSchema.optional(),
  })
  .strict()
  .refine((input) => Boolean(input.qrToken) !== Boolean(input.customerCode), {
    message: 'Leia o QR code ou digite o código do cliente.',
  });

export const teamMemberSchema = z
  .object({
    name: personNameSchema,
    email: emailSchema,
    password: passwordSchema,
    businessRole: z.enum(['manager', 'cashier']),
  })
  .strict();

export const webhookSchema = z.object({ webhookUrl: z.string().url().max(500) }).strict();

export async function getCompanyProfile(companyId: ObjectId) {
  const company = await collections.companies().findOne({ _id: companyId });
  if (!company) throw notFound('Empresa');
  return {
    companyId: company._id.toHexString(),
    name: company.name,
    slug: company.slug,
    category: company.category,
    city: company.city,
    brandColor: company.brandColor,
    webhookUrl: company.webhookUrl,
    status: company.status,
  };
}

export async function updateCompanyProfile(context: BusinessContext, input: z.infer<typeof companyProfileSchema>) {
  await collections.companies().updateOne(
    { _id: context.companyId },
    { $set: { ...input, updatedAt: new Date() } },
    { ignoreUndefined: true },
  );
  return getCompanyProfile(context.companyId);
}

export async function getDashboard(companyId: ObjectId) {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const now = new Date();

  const [cardsCount, stampsAggregation, redemptionsCount, activeCampaigns, recentTransactions] = await Promise.all([
    collections.loyaltyCards().countDocuments({ companyId }),
    collections
      .stampTransactions()
      .aggregate<{ totalStamps: number }>([
        { $match: { companyId, createdAt: { $gte: since }, transactionType: { $in: ['earn', 'bonus'] } } },
        { $group: { _id: null, totalStamps: { $sum: '$quantity' } } },
      ])
      .toArray(),
    collections.redemptions().countDocuments({ companyId, status: 'confirmed', confirmedAt: { $gte: since } }),
    collections.campaigns().countDocuments({
      companyId,
      status: 'active',
      startsAt: { $lte: now },
      $or: [{ endsAt: { $exists: false } }, { endsAt: { $gt: now } }],
    }),
    collections.stampTransactions().find({ companyId }).sort({ createdAt: -1 }).limit(10).toArray(),
  ]);

  const customers = await collections
    .users()
    .find({ _id: { $in: recentTransactions.map((transaction) => transaction.customerId) } }, { projection: { name: 1 } })
    .toArray();
  const firstNames = new Map(customers.map((customer) => [customer._id.toHexString(), getFirstName(customer.name)]));

  return {
    totals: {
      loyaltyCards: cardsCount,
      stampsLast30Days: stampsAggregation[0]?.totalStamps ?? 0,
      redemptionsLast30Days: redemptionsCount,
      activeCampaigns,
    },
    recentActivity: recentTransactions.map((transaction) => ({
      transactionId: transaction._id.toHexString(),
      transactionType: transaction.transactionType,
      quantity: transaction.quantity,
      source: transaction.source,
      customerFirstName: firstNames.get(transaction.customerId.toHexString()) ?? 'Cliente',
      createdAt: transaction.createdAt,
    })),
  };
}

export async function listCompanyCustomers(companyId: ObjectId, page: number, pageSize: number) {
  const cards = await collections
    .loyaltyCards()
    .find({ companyId })
    .sort({ updatedAt: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .toArray();

  const [customers, programs] = await Promise.all([
    collections
      .users()
      .find({ _id: { $in: cards.map((card) => card.customerId) } }, { projection: { name: 1, email: 1, deletedAt: 1 } })
      .toArray(),
    collections.loyaltyPrograms().find({ companyId }, { projection: { name: 1 } }).toArray(),
  ]);
  const customersById = new Map(customers.map((customer) => [customer._id.toHexString(), customer]));
  const programNames = new Map(programs.map((program) => [program._id.toHexString(), program.name]));

  return cards.map((card) => {
    const customer = customersById.get(card.customerId.toHexString());
    const isActive = customer && !customer.deletedAt;
    return {
      cardId: card._id.toHexString(),
      customerFirstName: isActive ? getFirstName(customer.name) : 'Conta excluída',
      maskedEmail: isActive ? maskEmail(customer.email) : '',
      programName: programNames.get(card.programId.toHexString()) ?? '',
      stampsBalance: card.stampsBalance,
      lifetimeStamps: card.lifetimeStamps,
      lifetimeRedemptions: card.lifetimeRedemptions,
      lastStampAt: card.lastStampAt,
    };
  });
}

async function resolveCustomerForStamp(input: z.infer<typeof giveStampsSchema>) {
  if (input.qrToken) {
    let payload;
    try {
      payload = await verifyQrToken(input.qrToken);
    } catch {
      throw badRequest('invalidQrCode', 'QR code inválido ou expirado. Peça para o cliente atualizar a tela.');
    }
    try {
      await collections.usedQrTokens().insertOne({ _id: payload.tokenId, expiresAt: payload.expiresAt });
    } catch (error) {
      if (isDuplicateKeyError(error)) throw conflict('qrCodeAlreadyUsed', 'Esse QR code já foi usado. Peça para o cliente gerar outro.');
      throw error;
    }
    return { customerId: new ObjectId(payload.customerId), source: 'qrCode' as const, idempotencyKey: `qr:${payload.tokenId}` };
  }

  const customer = await collections
    .users()
    .findOne({ customerCode: input.customerCode, accountType: 'customer', deletedAt: { $exists: false } }, { projection: { _id: 1 } });
  if (!customer) throw notFound('Cliente');
  return { customerId: customer._id, source: 'customerCode' as const, idempotencyKey: `code:${generateRandomToken(16)}` };
}

/** Caixa dando selo pelo QR do cliente ou pelo código digitado. */
export async function giveStamps(context: BusinessContext, input: z.infer<typeof giveStampsSchema>) {
  const { customerId, source, idempotencyKey } = await resolveCustomerForStamp(input);

  const recentStamp = await collections.stampTransactions().findOne(
    {
      customerId,
      companyId: context.companyId,
      transactionType: 'earn',
      createdAt: { $gt: new Date(Date.now() - minimumSecondsBetweenStamps * 1000) },
    },
    { projection: { _id: 1 } },
  );
  if (recentStamp) throw conflict('stampTooSoon', 'Esse cliente acabou de receber selo. Aguarde 1 minuto para evitar duplicidade.');

  const result = await earnStampsForPurchase({
    companyId: context.companyId,
    customerId,
    purchase: { purchaseAmountCents: input.purchaseAmountCents },
    source,
    idempotencyKey,
    performedBy: context.userId,
  });
  const customer = await collections.users().findOne({ _id: customerId }, { projection: { name: 1 } });
  return { customerFirstName: getFirstName(customer?.name ?? ''), ...result };
}

export async function listTeam(companyId: ObjectId) {
  const members = await collections
    .users()
    .find({ companyId, accountType: 'business', deletedAt: { $exists: false } }, { projection: { name: 1, email: 1, businessRole: 1, createdAt: 1 } })
    .sort({ createdAt: 1 })
    .toArray();
  return members.map((member) => ({
    userId: member._id.toHexString(),
    name: member.name,
    email: member.email,
    businessRole: member.businessRole,
  }));
}

export async function addTeamMember(context: BusinessContext, input: z.infer<typeof teamMemberSchema>) {
  const emailInUse = await collections.users().findOne({ email: input.email, accountType: 'business' }, { projection: { _id: 1 } });
  if (emailInUse) throw conflict('emailInUse', 'Esse e-mail já está em uso por outro usuário de empresa.');

  const now = new Date();
  const member: UserDocument = {
    _id: new ObjectId(),
    accountType: 'business',
    name: input.name,
    email: input.email,
    passwordHash: await hashPassword(input.password),
    companyId: context.companyId,
    businessRole: input.businessRole,
    marketingOptIn: false,
    failedLoginCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  await collections.users().insertOne(member);
  recordAudit({ companyId: context.companyId, actorType: 'user', actorId: context.userId, action: 'team.memberAdded', targetId: member._id });
  return { userId: member._id.toHexString(), name: member.name, email: member.email, businessRole: member.businessRole };
}

export async function configureWebhook(context: BusinessContext, webhookUrl: string) {
  await assertSafeWebhookUrl(webhookUrl);
  const webhookSecret = `fdz_whsec_${generateRandomToken(32)}`;
  await collections.companies().updateOne(
    { _id: context.companyId },
    { $set: { webhookUrl, webhookSecretEncrypted: encryptField(webhookSecret), updatedAt: new Date() } },
  );
  recordAudit({ companyId: context.companyId, actorType: 'user', actorId: context.userId, action: 'webhook.configured' });
  return { webhookUrl, webhookSecret };
}

export async function removeWebhook(context: BusinessContext): Promise<void> {
  await collections.companies().updateOne(
    { _id: context.companyId },
    { $unset: { webhookUrl: '', webhookSecretEncrypted: '' }, $set: { updatedAt: new Date() } },
  );
}

export const testWebhook = (context: BusinessContext) => sendWebhookTest(context.companyId);
