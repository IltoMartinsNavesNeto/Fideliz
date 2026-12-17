import { ObjectId, type ClientSession } from 'mongodb';
import {
  collections,
  type LoyaltyCardDocument,
  type LoyaltyProgramDocument,
  type NotificationType,
  type StampSource,
  type StampTransactionType,
} from '../../infra/database/collections.js';
import { runInTransaction } from '../../infra/database/mongoClient.js';
import { badRequest, notFound } from '../../shared/errors/appError.js';
import { appliesToProgram, findActiveCampaigns } from '../campaigns/campaignQueries.js';
import { dispatchWebhook } from '../integrations/webhookDispatcher.js';
import { createNotification } from '../notifications/notificationService.js';
import { calculateStamps, findUnlockedRewards, type PurchaseDetails } from './stampEngine.js';

const duplicateKeyErrorCode = 11000;

export const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === duplicateKeyErrorCode;

interface CreditStampsParams {
  companyId: ObjectId;
  programId: ObjectId;
  customerId: ObjectId;
  quantity: number;
  transactionType: Extract<StampTransactionType, 'earn' | 'bonus'>;
  source: StampSource;
  idempotencyKey: string;
  externalPurchaseId?: string;
  purchaseAmountCents?: number;
  campaignIds?: ObjectId[];
  performedBy?: ObjectId;
  apiKeyId?: ObjectId;
}

interface CreditStampsResult {
  card: LoyaltyCardDocument;
  previousBalance: number;
  cardWasCreated: boolean;
}

/** Cria o cartão se preciso, soma os selos e grava o extrato — tudo dentro da mesma transação. */
async function creditStamps(session: ClientSession, params: CreditStampsParams): Promise<CreditStampsResult> {
  const now = new Date();
  const card = await collections.loyaltyCards().findOneAndUpdate(
    { customerId: params.customerId, programId: params.programId },
    {
      $setOnInsert: { companyId: params.companyId, lifetimeRedemptions: 0, createdAt: now },
      $inc: { stampsBalance: params.quantity, lifetimeStamps: params.quantity },
      $set: { lastStampAt: now, updatedAt: now },
    },
    { upsert: true, returnDocument: 'after', session },
  );
  if (!card) throw new Error('Falha ao atualizar o cartão.');

  await collections.stampTransactions().insertOne(
    {
      _id: new ObjectId(),
      companyId: params.companyId,
      programId: params.programId,
      cardId: card._id,
      customerId: params.customerId,
      transactionType: params.transactionType,
      quantity: params.quantity,
      source: params.source,
      idempotencyKey: params.idempotencyKey,
      externalPurchaseId: params.externalPurchaseId,
      purchaseAmountCents: params.purchaseAmountCents,
      campaignIds: params.campaignIds?.length ? params.campaignIds : undefined,
      performedBy: params.performedBy,
      apiKeyId: params.apiKeyId,
      createdAt: now,
    },
    { session, ignoreUndefined: true },
  );

  return { card, previousBalance: card.stampsBalance - params.quantity, cardWasCreated: card.createdAt.getTime() === now.getTime() };
}

export interface EarnStampsCommand {
  companyId: ObjectId;
  customerId: ObjectId;
  purchase: PurchaseDetails;
  source: StampSource;
  idempotencyKey: string;
  externalPurchaseId?: string;
  performedBy?: ObjectId;
  apiKeyId?: ObjectId;
}

export interface ProgramStampResult {
  programId: string;
  programName: string;
  cardId: string;
  stampsEarned: number;
  stampsBalance: number;
  stampsRequired: number;
  rewardsUnlocked: { rewardId: string; title: string }[];
}

export interface EarnStampsResult {
  alreadyProcessed: boolean;
  totalStampsEarned: number;
  programs: ProgramStampResult[];
}

const buildProgramKey = (idempotencyKey: string, programId: ObjectId) => `${idempotencyKey}:${programId.toHexString()}`;

async function loadActivePrograms(companyId: ObjectId): Promise<LoyaltyProgramDocument[]> {
  const programs = await collections.loyaltyPrograms().find({ companyId, status: 'active' }).toArray();
  if (programs.length === 0) {
    throw badRequest('noActiveProgram', 'Esta empresa ainda não tem um programa de fidelidade ativo.');
  }
  return programs;
}

async function summarizePreviousResult(
  command: EarnStampsCommand,
  programs: LoyaltyProgramDocument[],
  previousQuantities: Map<string, number>,
): Promise<EarnStampsResult> {
  const cards = await collections
    .loyaltyCards()
    .find({ customerId: command.customerId, programId: { $in: programs.map((program) => program._id) } })
    .toArray();
  const results = cards.map((card) => {
    const program = programs.find((candidate) => candidate._id.equals(card.programId));
    return {
      programId: card.programId.toHexString(),
      programName: program?.name ?? '',
      cardId: card._id.toHexString(),
      stampsEarned: previousQuantities.get(card.programId.toHexString()) ?? 0,
      stampsBalance: card.stampsBalance,
      stampsRequired: program?.stampsRequired ?? 0,
      rewardsUnlocked: [],
    };
  });
  return {
    alreadyProcessed: true,
    totalStampsEarned: results.reduce((total, result) => total + result.stampsEarned, 0),
    programs: results,
  };
}

/** Ponto único para dar selos: PDV/pagamento (integração), QR code e código do cliente. */
export async function earnStampsForPurchase(command: EarnStampsCommand): Promise<EarnStampsResult> {
  const programs = await loadActivePrograms(command.companyId);

  const previousTransactions = await collections
    .stampTransactions()
    .find({
      companyId: command.companyId,
      idempotencyKey: { $in: programs.map((program) => buildProgramKey(command.idempotencyKey, program._id)) },
    })
    .toArray();
  if (previousTransactions.length > 0) {
    const previousQuantities = new Map(previousTransactions.map((transaction) => [transaction.programId.toHexString(), transaction.quantity]));
    return summarizePreviousResult(command, programs, previousQuantities);
  }

  const activeCampaigns = await findActiveCampaigns(command.companyId, ['doubleStamps', 'bonusStamps']);
  const stampPlans = programs
    .map((program) => ({
      program,
      calculation: calculateStamps(
        program,
        command.purchase,
        activeCampaigns.filter((campaign) => appliesToProgram(campaign, program._id)),
      ),
    }))
    .filter(({ calculation }) => calculation.totalStamps > 0);

  if (stampPlans.length === 0) return { alreadyProcessed: false, totalStampsEarned: 0, programs: [] };

  const createdCards: LoyaltyCardDocument[] = [];
  const results = await runInTransaction(async (session) => {
    createdCards.length = 0;
    const programResults: ProgramStampResult[] = [];

    for (const { program, calculation } of stampPlans) {
      const { card, previousBalance, cardWasCreated } = await creditStamps(session, {
        companyId: command.companyId,
        programId: program._id,
        customerId: command.customerId,
        quantity: calculation.totalStamps,
        transactionType: 'earn',
        source: command.source,
        idempotencyKey: buildProgramKey(command.idempotencyKey, program._id),
        externalPurchaseId: command.externalPurchaseId,
        purchaseAmountCents: command.purchase.purchaseAmountCents,
        campaignIds: calculation.appliedCampaignIds,
        performedBy: command.performedBy,
        apiKeyId: command.apiKeyId,
      });
      if (cardWasCreated) createdCards.push(card);

      const rewardsUnlocked = findUnlockedRewards(program.rewards, previousBalance, card.stampsBalance);
      await createNotification(
        rewardsUnlocked.length > 0
          ? {
              userId: command.customerId,
              companyId: command.companyId,
              notificationType: 'rewardUnlocked',
              title: 'Prêmio liberado! 🎉',
              message: `Você já pode resgatar: ${rewardsUnlocked.map((reward) => reward.title).join(', ')}.`,
            }
          : {
              userId: command.customerId,
              companyId: command.companyId,
              notificationType: 'stampsEarned',
              title: `+${calculation.totalStamps} selo(s)`,
              message: `Seu cartão "${program.name}" agora tem ${card.stampsBalance} selo(s).`,
            },
        session,
      );

      programResults.push({
        programId: program._id.toHexString(),
        programName: program.name,
        cardId: card._id.toHexString(),
        stampsEarned: calculation.totalStamps,
        stampsBalance: card.stampsBalance,
        stampsRequired: program.stampsRequired,
        rewardsUnlocked: rewardsUnlocked.map(({ rewardId, title }) => ({ rewardId, title })),
      });
    }
    return programResults;
  });

  for (const card of createdCards) await grantWelcomeBonusIfEligible(card);

  const customer = await collections.users().findOne({ _id: command.customerId }, { projection: { customerCode: 1 } });
  const webhookData = { customerCode: customer?.customerCode, externalPurchaseId: command.externalPurchaseId, programs: results };
  dispatchWebhook(command.companyId, 'stamps.earned', webhookData);
  if (results.some((result) => result.rewardsUnlocked.length > 0)) dispatchWebhook(command.companyId, 'reward.unlocked', webhookData);

  return { alreadyProcessed: false, totalStampsEarned: results.reduce((total, result) => total + result.stampsEarned, 0), programs: results };
}

export interface BonusStampsCommand {
  companyId: ObjectId;
  programId: ObjectId;
  customerId: ObjectId;
  quantity: number;
  campaignId: ObjectId;
  idempotencyKey: string;
  notificationType: NotificationType;
  notificationTitle: string;
  notificationMessage: string;
}

/** Bônus de campanha (aniversário, boas-vindas). Devolve false se já tinha sido concedido. */
export async function grantBonusStamps(command: BonusStampsCommand): Promise<boolean> {
  try {
    await runInTransaction(async (session) => {
      await creditStamps(session, {
        companyId: command.companyId,
        programId: command.programId,
        customerId: command.customerId,
        quantity: command.quantity,
        transactionType: 'bonus',
        source: 'campaign',
        idempotencyKey: command.idempotencyKey,
        campaignIds: [command.campaignId],
      });
      await createNotification(
        {
          userId: command.customerId,
          companyId: command.companyId,
          notificationType: command.notificationType,
          title: command.notificationTitle,
          message: command.notificationMessage,
        },
        session,
      );
    });
    return true;
  } catch (error) {
    if (isDuplicateKeyError(error)) return false;
    throw error;
  }
}

export async function grantWelcomeBonusIfEligible(card: LoyaltyCardDocument): Promise<void> {
  const [welcomeCampaign] = (await findActiveCampaigns(card.companyId, ['welcome'])).filter((campaign) =>
    appliesToProgram(campaign, card.programId),
  );
  if (!welcomeCampaign || welcomeCampaign.bonusStamps < 1) return;

  await grantBonusStamps({
    companyId: card.companyId,
    programId: card.programId,
    customerId: card.customerId,
    quantity: welcomeCampaign.bonusStamps,
    campaignId: welcomeCampaign._id,
    idempotencyKey: `welcome:${welcomeCampaign._id.toHexString()}:${card._id.toHexString()}`,
    notificationType: 'welcome',
    notificationTitle: welcomeCampaign.title,
    notificationMessage: welcomeCampaign.message,
  });
}

export interface ReversalResult {
  programId: string;
  stampsRemoved: number;
  stampsBalance: number;
}

/** Estorno/cancelamento da compra no PDV: retira os selos que aquela compra gerou. */
export async function reversePurchase(companyId: ObjectId, externalPurchaseId: string, apiKeyId?: ObjectId): Promise<ReversalResult[]> {
  const originalTransactions = await collections
    .stampTransactions()
    .find({ companyId, externalPurchaseId, transactionType: 'earn' })
    .toArray();
  if (originalTransactions.length === 0) throw notFound('Compra');

  const reversals = await runInTransaction(async (session) => {
    const reversalResults: ReversalResult[] = [];
    for (const original of originalTransactions) {
      const reversalKey = `reversal:${original.idempotencyKey}`;
      const alreadyReversed = await collections.stampTransactions().findOne({ companyId, idempotencyKey: reversalKey }, { session });
      if (alreadyReversed) continue;

      const card = await collections.loyaltyCards().findOne({ _id: original.cardId }, { session });
      if (!card) continue;

      const stampsToRemove = Math.min(original.quantity, card.stampsBalance);
      const now = new Date();
      await collections.loyaltyCards().updateOne(
        { _id: card._id },
        { $inc: { stampsBalance: -stampsToRemove }, $set: { updatedAt: now } },
        { session },
      );
      await collections.stampTransactions().insertOne(
        {
          _id: new ObjectId(),
          companyId,
          programId: original.programId,
          cardId: card._id,
          customerId: card.customerId,
          transactionType: 'reversal',
          quantity: -stampsToRemove,
          source: 'integration',
          idempotencyKey: reversalKey,
          externalPurchaseId,
          apiKeyId,
          createdAt: now,
        },
        { session, ignoreUndefined: true },
      );
      reversalResults.push({
        programId: original.programId.toHexString(),
        stampsRemoved: stampsToRemove,
        stampsBalance: card.stampsBalance - stampsToRemove,
      });
    }
    return reversalResults;
  });

  dispatchWebhook(companyId, 'purchase.reversed', { externalPurchaseId, programs: reversals });
  return reversals;
}
