import { ObjectId } from 'mongodb';
import { collections, type RedemptionDocument } from '../../infra/database/collections.js';
import { runInTransaction } from '../../infra/database/mongoClient.js';
import { badRequest, notFound } from '../../shared/errors/appError.js';
import type { BusinessContext } from '../../shared/http/authGuard.js';
import { getFirstName } from '../../shared/privacy/dataMasking.js';
import { generateReadableCode } from '../../shared/security/cryptoUtils.js';
import { recordAudit } from '../audit/auditLogger.js';
import { dispatchWebhook } from '../integrations/webhookDispatcher.js';
import { createNotification } from '../notifications/notificationService.js';
import { isDuplicateKeyError } from './stampService.js';

const redemptionCodeLength = 6;
const redemptionValidityMinutes = 15;

const toRedemptionView = (redemption: RedemptionDocument) => ({
  redemptionId: redemption._id.toHexString(),
  code: redemption.code,
  rewardTitle: redemption.rewardTitle,
  stampsCost: redemption.stampsCost,
  expiresAt: redemption.expiresAt,
});

/** O cliente gera o código; os selos só saem quando o caixa confirma (evita perder selo à toa). */
export async function requestRedemption(customerId: ObjectId, cardId: ObjectId, rewardId: string) {
  const card = await collections.loyaltyCards().findOne({ _id: cardId, customerId });
  if (!card) throw notFound('Cartão');

  const program = await collections.loyaltyPrograms().findOne({ _id: card.programId, status: 'active' });
  if (!program) throw badRequest('programInactive', 'Esse programa está pausado no momento.');

  const reward = program.rewards.find((candidate) => candidate.rewardId === rewardId);
  if (!reward) throw notFound('Prêmio');
  if (card.stampsBalance < reward.stampsCost) {
    throw badRequest('notEnoughStamps', `Faltam ${reward.stampsCost - card.stampsBalance} selo(s) para esse prêmio.`);
  }

  const now = new Date();
  const existingRedemption = await collections
    .redemptions()
    .findOne({ cardId, rewardId, status: 'pending', expiresAt: { $gt: now } });
  if (existingRedemption) return toRedemptionView(existingRedemption);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const redemption: RedemptionDocument = {
      _id: new ObjectId(),
      companyId: card.companyId,
      programId: card.programId,
      cardId,
      customerId,
      rewardId: reward.rewardId,
      rewardTitle: reward.title,
      stampsCost: reward.stampsCost,
      code: generateReadableCode(redemptionCodeLength),
      status: 'pending',
      expiresAt: new Date(now.getTime() + redemptionValidityMinutes * 60_000),
      createdAt: now,
    };
    try {
      await collections.redemptions().insertOne(redemption);
      return toRedemptionView(redemption);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
    }
  }
  throw new Error('Não foi possível gerar um código de resgate.');
}

export async function confirmRedemption(context: BusinessContext, rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  const confirmation = await runInTransaction(async (session) => {
    const now = new Date();
    const redemption = await collections.redemptions().findOneAndUpdate(
      { companyId: context.companyId, code, status: 'pending', expiresAt: { $gt: now } },
      { $set: { status: 'confirmed', confirmedAt: now, confirmedBy: context.userId } },
      { session, returnDocument: 'after' },
    );
    if (!redemption) throw badRequest('invalidRedemptionCode', 'Código inválido ou expirado. Peça para o cliente gerar outro.');

    const card = await collections.loyaltyCards().findOneAndUpdate(
      { _id: redemption.cardId, stampsBalance: { $gte: redemption.stampsCost } },
      { $inc: { stampsBalance: -redemption.stampsCost, lifetimeRedemptions: 1 }, $set: { updatedAt: now } },
      { session, returnDocument: 'after' },
    );
    if (!card) throw badRequest('notEnoughStamps', 'O cliente não tem mais selos suficientes para esse prêmio.');

    await collections.stampTransactions().insertOne(
      {
        _id: new ObjectId(),
        companyId: context.companyId,
        programId: redemption.programId,
        cardId: card._id,
        customerId: card.customerId,
        transactionType: 'redeem',
        quantity: -redemption.stampsCost,
        source: 'redemption',
        idempotencyKey: `redemption:${redemption._id.toHexString()}`,
        redemptionId: redemption._id,
        performedBy: context.userId,
        createdAt: now,
      },
      { session },
    );
    await createNotification(
      {
        userId: card.customerId,
        companyId: context.companyId,
        notificationType: 'redemptionConfirmed',
        title: 'Prêmio resgatado ✅',
        message: `Aproveite: ${redemption.rewardTitle}. Seu saldo agora é ${card.stampsBalance} selo(s).`,
      },
      session,
    );
    return { redemption, stampsBalance: card.stampsBalance };
  });

  const customer = await collections.users().findOne({ _id: confirmation.redemption.customerId }, { projection: { name: 1, customerCode: 1 } });
  recordAudit({
    companyId: context.companyId,
    actorType: 'user',
    actorId: context.userId,
    action: 'redemption.confirmed',
    targetId: confirmation.redemption._id,
  });
  dispatchWebhook(context.companyId, 'redemption.confirmed', {
    customerCode: customer?.customerCode,
    rewardId: confirmation.redemption.rewardId,
    rewardTitle: confirmation.redemption.rewardTitle,
    stampsCost: confirmation.redemption.stampsCost,
  });

  return {
    rewardTitle: confirmation.redemption.rewardTitle,
    customerFirstName: getFirstName(customer?.name ?? ''),
    stampsBalance: confirmation.stampsBalance,
  };
}

export async function expirePendingRedemptions(): Promise<number> {
  const result = await collections
    .redemptions()
    .updateMany({ status: 'pending', expiresAt: { $lte: new Date() } }, { $set: { status: 'expired' } });
  return result.modifiedCount;
}
