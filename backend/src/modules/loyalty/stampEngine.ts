import type { CampaignDocument, LoyaltyProgramDocument, RewardModel } from '../../infra/database/collections.js';

export interface PurchaseItem {
  sku: string;
  quantity: number;
}

export interface PurchaseDetails {
  purchaseAmountCents?: number;
  items?: PurchaseItem[];
}

export interface StampCalculation {
  baseStamps: number;
  totalStamps: number;
  appliedCampaignIds: CampaignDocument['_id'][];
}

/** Regra pura (sem banco): fácil de testar e de explicar para o lojista. */
export function calculateBaseStamps(program: LoyaltyProgramDocument, purchase: PurchaseDetails): number {
  const { purchaseAmountCents, items = [] } = purchase;

  switch (program.ruleType) {
    case 'perPurchase':
      if (purchaseAmountCents === undefined) return 1;
      return purchaseAmountCents >= program.minPurchaseAmountCents ? 1 : 0;
    case 'perAmount':
      if (purchaseAmountCents === undefined || !program.amountPerStampCents) return 0;
      return Math.floor(purchaseAmountCents / program.amountPerStampCents);
    case 'perProduct': {
      const eligibleSkus = new Set(program.eligibleSkus);
      return items.filter((item) => eligibleSkus.has(item.sku)).reduce((total, item) => total + item.quantity, 0);
    }
  }
}

export function calculateStamps(
  program: LoyaltyProgramDocument,
  purchase: PurchaseDetails,
  activeCampaigns: CampaignDocument[],
): StampCalculation {
  const baseStamps = calculateBaseStamps(program, purchase);
  if (baseStamps === 0) return { baseStamps, totalStamps: 0, appliedCampaignIds: [] };

  const multiplierCampaigns = activeCampaigns.filter((campaign) => campaign.campaignType === 'doubleStamps');
  const bonusCampaigns = activeCampaigns.filter((campaign) => campaign.campaignType === 'bonusStamps');

  const highestMultiplier = Math.max(1, ...multiplierCampaigns.map((campaign) => campaign.stampMultiplier));
  const totalBonus = bonusCampaigns.reduce((total, campaign) => total + campaign.bonusStamps, 0);
  const uncappedStamps = baseStamps * highestMultiplier + totalBonus;

  return {
    baseStamps,
    totalStamps: Math.min(uncappedStamps, program.maxStampsPerPurchase),
    appliedCampaignIds: [...multiplierCampaigns, ...bonusCampaigns].map((campaign) => campaign._id),
  };
}

export function findUnlockedRewards(rewards: RewardModel[], previousBalance: number, newBalance: number): RewardModel[] {
  return rewards.filter((reward) => previousBalance < reward.stampsCost && newBalance >= reward.stampsCost);
}

export function findNextReward(rewards: RewardModel[], stampsBalance: number) {
  const sortedRewards = [...rewards].sort((first, second) => first.stampsCost - second.stampsCost);
  const nextReward = sortedRewards.find((reward) => reward.stampsCost > stampsBalance) ?? sortedRewards.at(-1);
  if (!nextReward) return null;
  return {
    rewardId: nextReward.rewardId,
    title: nextReward.title,
    stampsCost: nextReward.stampsCost,
    stampsMissing: Math.max(nextReward.stampsCost - stampsBalance, 0),
  };
}
