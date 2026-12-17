export type AccountType = 'customer' | 'business';
export type BusinessRole = 'owner' | 'manager' | 'cashier';
export type RuleType = 'perPurchase' | 'perAmount' | 'perProduct';
export type RewardType = 'freeProduct' | 'discountPercent' | 'discountAmount' | 'gift';
export type CampaignType = 'welcome' | 'birthday' | 'doubleStamps' | 'bonusStamps' | 'marketing';
export type CampaignStatus = 'active' | 'paused' | 'ended';
export type TransactionType = 'earn' | 'bonus' | 'redeem' | 'reversal' | 'expire';

export interface UserProfile {
  userId: string;
  name: string;
  email: string;
  accountType: AccountType;
  customerCode?: string;
  marketingOptIn: boolean;
  companyId?: string;
  companyName?: string;
  businessRole?: BusinessRole;
}

export interface SessionResponse {
  accessToken: string;
  expiresInSeconds: number;
  user: UserProfile;
}

export interface NextReward {
  rewardId: string;
  title: string;
  stampsCost: number;
  stampsMissing: number;
}

export interface CardSummary {
  cardId: string;
  companyId: string;
  companyName: string;
  companyCategory?: string;
  brandColor?: string;
  programId: string;
  programName: string;
  programStatus: 'active' | 'paused' | 'archived';
  stampsBalance: number;
  stampsRequired: number;
  lifetimeStamps: number;
  nextReward: NextReward | null;
  lastStampAt?: string;
}

export interface Reward {
  rewardId?: string;
  title: string;
  description?: string;
  stampsCost: number;
  rewardType: RewardType;
  rewardValue?: number;
}

export interface CardDetail {
  card: CardSummary;
  programDescription?: string;
  stampsExpireInDays?: number;
  rewards: (Reward & { rewardId: string; canRedeem: boolean })[];
  transactions: { transactionId: string; transactionType: TransactionType; quantity: number; source: string; createdAt: string }[];
  pendingRedemption: { code: string; rewardTitle: string; expiresAt: string } | null;
}

export interface Redemption {
  redemptionId: string;
  code: string;
  rewardTitle: string;
  stampsCost: number;
  expiresAt: string;
}

export interface DiscoverCompany {
  companyId: string;
  name: string;
  category?: string;
  city?: string;
  brandColor?: string;
  programs: {
    programId: string;
    name: string;
    stampsRequired: number;
    ruleDescription: string;
    topReward?: string;
    joined: boolean;
  }[];
}

export interface Campaign {
  campaignId: string;
  campaignType: CampaignType;
  title: string;
  message: string;
  programId?: string;
  bonusStamps: number;
  stampMultiplier: number;
  startsAt: string;
  endsAt?: string;
  status: CampaignStatus;
  companyName?: string;
}

export interface FeedResponse {
  notifications: { notificationId: string; notificationType: string; title: string; message: string; isRead: boolean; createdAt: string }[];
  campaigns: Campaign[];
}

export interface Program {
  programId: string;
  name: string;
  description?: string;
  ruleType: RuleType;
  stampsRequired: number;
  minPurchaseAmountCents: number;
  amountPerStampCents?: number;
  eligibleSkus: string[];
  maxStampsPerPurchase: number;
  stampsExpireInDays?: number;
  rewards: Reward[];
  status: 'active' | 'paused' | 'archived';
}

export interface Dashboard {
  totals: { loyaltyCards: number; stampsLast30Days: number; redemptionsLast30Days: number; activeCampaigns: number };
  recentActivity: { transactionId: string; transactionType: TransactionType; quantity: number; customerFirstName: string; createdAt: string }[];
}

export interface CompanyCustomer {
  cardId: string;
  customerFirstName: string;
  maskedEmail: string;
  programName: string;
  stampsBalance: number;
  lifetimeStamps: number;
  lifetimeRedemptions: number;
  lastStampAt?: string;
}

export interface EarnStampsResult {
  customerFirstName?: string;
  alreadyProcessed: boolean;
  totalStampsEarned: number;
  programs: { programName: string; stampsEarned: number; stampsBalance: number; stampsRequired: number; rewardsUnlocked: { title: string }[] }[];
}

export interface ApiKey {
  apiKeyId: string;
  name: string;
  keyId: string;
  scopes: string[];
  lastUsedAt?: string;
  revokedAt?: string;
  createdAt: string;
  signingSecret?: string;
}

export interface TeamMember {
  userId: string;
  name: string;
  email: string;
  businessRole: BusinessRole;
}

export interface CompanyProfile {
  companyId: string;
  name: string;
  category?: string;
  city?: string;
  brandColor?: string;
  webhookUrl?: string;
}
