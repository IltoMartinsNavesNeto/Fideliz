import { ObjectId } from 'mongodb';
import {
  collections,
  type CompanyDocument,
  type LoyaltyCardDocument,
  type LoyaltyProgramDocument,
} from '../../infra/database/collections.js';
import { badRequest, notFound } from '../../shared/errors/appError.js';
import { escapeRegex } from '../../shared/security/cryptoUtils.js';
import { findNextReward } from './stampEngine.js';
import { grantWelcomeBonusIfEligible } from './stampService.js';

export interface CardSummary {
  cardId: string;
  companyId: string;
  companyName: string;
  companyCategory?: string;
  brandColor?: string;
  programId: string;
  programName: string;
  ruleType: LoyaltyProgramDocument['ruleType'];
  programStatus: LoyaltyProgramDocument['status'];
  stampsBalance: number;
  stampsRequired: number;
  lifetimeStamps: number;
  nextReward: ReturnType<typeof findNextReward>;
  lastStampAt?: Date;
}

async function buildCardSummaries(cards: LoyaltyCardDocument[]): Promise<CardSummary[]> {
  if (cards.length === 0) return [];
  const [programs, companies] = await Promise.all([
    collections.loyaltyPrograms().find({ _id: { $in: cards.map((card) => card.programId) } }).toArray(),
    collections
      .companies()
      .find({ _id: { $in: cards.map((card) => card.companyId) } }, { projection: { name: 1, category: 1, brandColor: 1 } })
      .toArray(),
  ]);
  const programsById = new Map(programs.map((program) => [program._id.toHexString(), program]));
  const companiesById = new Map(companies.map((company) => [company._id.toHexString(), company]));

  return cards.flatMap((card) => {
    const program = programsById.get(card.programId.toHexString());
    const company = companiesById.get(card.companyId.toHexString());
    if (!program || !company || program.status === 'archived') return [];
    return [
      {
        cardId: card._id.toHexString(),
        companyId: company._id.toHexString(),
        companyName: company.name,
        companyCategory: company.category,
        brandColor: company.brandColor,
        programId: program._id.toHexString(),
        programName: program.name,
        ruleType: program.ruleType,
        programStatus: program.status,
        stampsBalance: card.stampsBalance,
        stampsRequired: program.stampsRequired,
        lifetimeStamps: card.lifetimeStamps,
        nextReward: findNextReward(program.rewards, card.stampsBalance),
        lastStampAt: card.lastStampAt,
      },
    ];
  });
}

export async function listCustomerCards(customerId: ObjectId): Promise<CardSummary[]> {
  const cards = await collections.loyaltyCards().find({ customerId }).sort({ updatedAt: -1 }).limit(100).toArray();
  return buildCardSummaries(cards);
}

export async function getCustomerCardDetail(customerId: ObjectId, cardId: ObjectId) {
  const card = await collections.loyaltyCards().findOne({ _id: cardId, customerId });
  if (!card) throw notFound('Cartão');

  const [[summary], program, transactions, pendingRedemption] = await Promise.all([
    buildCardSummaries([card]),
    collections.loyaltyPrograms().findOne({ _id: card.programId }),
    collections
      .stampTransactions()
      .find({ cardId: card._id }, { projection: { transactionType: 1, quantity: 1, source: 1, createdAt: 1 } })
      .sort({ createdAt: -1 })
      .limit(30)
      .toArray(),
    collections.redemptions().findOne({ cardId: card._id, status: 'pending', expiresAt: { $gt: new Date() } }),
  ]);
  if (!summary || !program) throw notFound('Cartão');

  return {
    card: summary,
    programDescription: program.description,
    stampsExpireInDays: program.stampsExpireInDays,
    rewards: [...program.rewards]
      .sort((first, second) => first.stampsCost - second.stampsCost)
      .map((reward) => ({ ...reward, canRedeem: program.status === 'active' && card.stampsBalance >= reward.stampsCost })),
    transactions: transactions.map((transaction) => ({
      transactionId: transaction._id.toHexString(),
      transactionType: transaction.transactionType,
      quantity: transaction.quantity,
      source: transaction.source,
      createdAt: transaction.createdAt,
    })),
    pendingRedemption: pendingRedemption
      ? { code: pendingRedemption.code, rewardTitle: pendingRedemption.rewardTitle, expiresAt: pendingRedemption.expiresAt }
      : null,
  };
}

function describeRule(program: LoyaltyProgramDocument): string {
  const formatMoney = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  switch (program.ruleType) {
    case 'perPurchase':
      return program.minPurchaseAmountCents > 0
        ? `1 selo por compra acima de ${formatMoney(program.minPurchaseAmountCents)}`
        : '1 selo por compra';
    case 'perAmount':
      return `1 selo a cada ${formatMoney(program.amountPerStampCents ?? 0)} em compras`;
    case 'perProduct':
      return '1 selo por produto participante';
  }
}

export async function discoverCompanies(customerId: ObjectId, searchText?: string) {
  const companyFilter: Record<string, unknown> = { status: 'active' };
  if (searchText) companyFilter.name = { $regex: escapeRegex(searchText), $options: 'i' };

  const companies: Pick<CompanyDocument, '_id' | 'name' | 'category' | 'city' | 'brandColor'>[] = await collections
    .companies()
    .find(companyFilter, { projection: { name: 1, category: 1, city: 1, brandColor: 1 } })
    .sort({ name: 1 })
    .limit(30)
    .toArray();
  if (companies.length === 0) return [];

  const companyIds = companies.map((company) => company._id);
  const [programs, customerCards] = await Promise.all([
    collections.loyaltyPrograms().find({ companyId: { $in: companyIds }, status: 'active' }).toArray(),
    collections.loyaltyCards().find({ customerId, companyId: { $in: companyIds } }, { projection: { programId: 1 } }).toArray(),
  ]);
  const joinedProgramIds = new Set(customerCards.map((card) => card.programId.toHexString()));

  return companies
    .map((company) => ({
      companyId: company._id.toHexString(),
      name: company.name,
      category: company.category,
      city: company.city,
      brandColor: company.brandColor,
      programs: programs
        .filter((program) => program.companyId.equals(company._id))
        .map((program) => ({
          programId: program._id.toHexString(),
          name: program.name,
          stampsRequired: program.stampsRequired,
          ruleDescription: describeRule(program),
          topReward: findNextReward(program.rewards, 0)?.title,
          joined: joinedProgramIds.has(program._id.toHexString()),
        })),
    }))
    .filter((company) => company.programs.length > 0);
}

export async function joinProgram(customerId: ObjectId, programId: ObjectId): Promise<CardSummary> {
  const program = await collections.loyaltyPrograms().findOne({ _id: programId, status: 'active' });
  if (!program) throw badRequest('programUnavailable', 'Esse programa não está disponível.');

  const now = new Date();
  const card = await collections.loyaltyCards().findOneAndUpdate(
    { customerId, programId },
    {
      $setOnInsert: {
        companyId: program.companyId,
        stampsBalance: 0,
        lifetimeStamps: 0,
        lifetimeRedemptions: 0,
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true, returnDocument: 'after' },
  );
  if (!card) throw new Error('Falha ao criar o cartão.');
  if (card.createdAt.getTime() === now.getTime()) await grantWelcomeBonusIfEligible(card);

  const refreshedCard = (await collections.loyaltyCards().findOne({ _id: card._id })) ?? card;
  const [summary] = await buildCardSummaries([refreshedCard]);
  if (!summary) throw notFound('Cartão');
  return summary;
}

export async function getCompanyBalances(companyId: ObjectId, customerId: ObjectId) {
  const cards = await collections.loyaltyCards().find({ companyId, customerId }).toArray();
  return (await buildCardSummaries(cards)).map((summary) => ({
    programId: summary.programId,
    programName: summary.programName,
    stampsBalance: summary.stampsBalance,
    stampsRequired: summary.stampsRequired,
    nextReward: summary.nextReward,
  }));
}

export const toObjectId = (value: string): ObjectId => new ObjectId(value);
