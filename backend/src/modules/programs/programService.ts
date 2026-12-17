import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { collections, type LoyaltyProgramDocument } from '../../infra/database/collections.js';
import { badRequest, notFound } from '../../shared/errors/appError.js';
import type { BusinessContext } from '../../shared/http/authGuard.js';
import { generateRandomToken } from '../../shared/security/cryptoUtils.js';
import { moneyCentsSchema } from '../../shared/validation/commonSchemas.js';
import { recordAudit } from '../audit/auditLogger.js';

const maxActivePrograms = 5;

const rewardSchema = z
  .object({
    rewardId: z.string().max(32).optional(),
    title: z.string().trim().min(2).max(60),
    description: z.string().trim().max(200).optional(),
    stampsCost: z.number().int().min(1).max(100),
    rewardType: z.enum(['freeProduct', 'discountPercent', 'discountAmount', 'gift']),
    rewardValue: z.number().int().min(1).max(100_000_00).optional(),
  })
  .strict()
  .refine((reward) => reward.rewardType !== 'discountPercent' || (reward.rewardValue ?? 0) <= 100, {
    message: 'Desconto percentual vai de 1 a 100.',
    path: ['rewardValue'],
  });

export const programInputSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    description: z.string().trim().max(300).optional(),
    ruleType: z.enum(['perPurchase', 'perAmount', 'perProduct']),
    stampsRequired: z.number().int().min(1).max(30),
    minPurchaseAmountCents: moneyCentsSchema.default(0),
    amountPerStampCents: moneyCentsSchema.min(100).optional(),
    eligibleSkus: z.array(z.string().trim().min(1).max(64)).max(200).default([]),
    maxStampsPerPurchase: z.number().int().min(1).max(50).default(5),
    stampsExpireInDays: z.number().int().min(7).max(730).optional(),
    rewards: z.array(rewardSchema).min(1, 'Crie pelo menos 1 recompensa.').max(10),
    status: z.enum(['active', 'paused', 'archived']).default('active'),
  })
  .strict()
  .refine((program) => program.ruleType !== 'perAmount' || program.amountPerStampCents, {
    message: 'Informe a cada quantos reais o cliente ganha 1 selo.',
    path: ['amountPerStampCents'],
  })
  .refine((program) => program.ruleType !== 'perProduct' || program.eligibleSkus.length > 0, {
    message: 'Informe os códigos (SKU) dos produtos participantes.',
    path: ['eligibleSkus'],
  })
  .refine((program) => program.rewards.every((reward) => reward.stampsCost <= program.stampsRequired), {
    message: 'Nenhuma recompensa pode custar mais selos do que o tamanho do cartão.',
    path: ['rewards'],
  });

export type ProgramInput = z.infer<typeof programInputSchema>;

const toProgramView = (program: LoyaltyProgramDocument) => ({
  programId: program._id.toHexString(),
  name: program.name,
  description: program.description,
  ruleType: program.ruleType,
  stampsRequired: program.stampsRequired,
  minPurchaseAmountCents: program.minPurchaseAmountCents,
  amountPerStampCents: program.amountPerStampCents,
  eligibleSkus: program.eligibleSkus,
  maxStampsPerPurchase: program.maxStampsPerPurchase,
  stampsExpireInDays: program.stampsExpireInDays,
  rewards: program.rewards,
  status: program.status,
  createdAt: program.createdAt,
  updatedAt: program.updatedAt,
});

const normalizeRewards = (rewards: ProgramInput['rewards']) =>
  rewards.map((reward) => ({ ...reward, rewardId: reward.rewardId ?? generateRandomToken(6) }));

async function assertActiveProgramLimit(companyId: ObjectId, ignoredProgramId?: ObjectId): Promise<void> {
  const activeCount = await collections
    .loyaltyPrograms()
    .countDocuments({ companyId, status: 'active', ...(ignoredProgramId ? { _id: { $ne: ignoredProgramId } } : {}) });
  if (activeCount >= maxActivePrograms) {
    throw badRequest('tooManyPrograms', `Você pode ter até ${maxActivePrograms} programas ativos ao mesmo tempo.`);
  }
}

export async function listPrograms(companyId: ObjectId) {
  const programs = await collections
    .loyaltyPrograms()
    .find({ companyId, status: { $ne: 'archived' } })
    .sort({ createdAt: -1 })
    .toArray();
  return programs.map(toProgramView);
}

export async function createProgram(context: BusinessContext, input: ProgramInput) {
  if (input.status === 'active') await assertActiveProgramLimit(context.companyId);
  const now = new Date();
  const program: LoyaltyProgramDocument = {
    _id: new ObjectId(),
    companyId: context.companyId,
    ...input,
    rewards: normalizeRewards(input.rewards),
    createdAt: now,
    updatedAt: now,
  };
  await collections.loyaltyPrograms().insertOne(program, { ignoreUndefined: true });
  recordAudit({ companyId: context.companyId, actorType: 'user', actorId: context.userId, action: 'program.created', targetId: program._id });
  return toProgramView(program);
}

export async function updateProgram(context: BusinessContext, programId: ObjectId, input: ProgramInput) {
  if (input.status === 'active') await assertActiveProgramLimit(context.companyId, programId);
  const updatedProgram = await collections.loyaltyPrograms().findOneAndUpdate(
    { _id: programId, companyId: context.companyId },
    { $set: { ...input, rewards: normalizeRewards(input.rewards), updatedAt: new Date() } },
    { returnDocument: 'after', ignoreUndefined: true },
  );
  if (!updatedProgram) throw notFound('Programa');
  recordAudit({ companyId: context.companyId, actorType: 'user', actorId: context.userId, action: 'program.updated', targetId: programId });
  return toProgramView(updatedProgram);
}
