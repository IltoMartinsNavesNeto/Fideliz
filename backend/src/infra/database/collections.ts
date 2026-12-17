import type { ObjectId } from 'mongodb';
import { getDatabase } from './mongoClient.js';

// ---------- Tipos compartilhados ----------
export type AccountType = 'customer' | 'business';
export type BusinessRole = 'owner' | 'manager' | 'cashier';
export type StampRuleType = 'perPurchase' | 'perAmount' | 'perProduct';
export type RewardType = 'freeProduct' | 'discountPercent' | 'discountAmount' | 'gift';
export type ProgramStatus = 'active' | 'paused' | 'archived';
export type CampaignType = 'welcome' | 'birthday' | 'doubleStamps' | 'bonusStamps' | 'marketing';
export type CampaignStatus = 'active' | 'paused' | 'ended';
export type StampTransactionType = 'earn' | 'bonus' | 'redeem' | 'reversal' | 'expire';
export type StampSource = 'integration' | 'qrCode' | 'customerCode' | 'campaign' | 'redemption' | 'system';
export type RedemptionStatus = 'pending' | 'confirmed' | 'expired' | 'cancelled';
export type ApiScope = 'purchases:write' | 'balances:read';
export type NotificationType = 'stampsEarned' | 'rewardUnlocked' | 'redemptionConfirmed' | 'birthday' | 'welcome';

// ---------- Documentos ----------
export interface UserDocument {
  _id: ObjectId;
  accountType: AccountType;
  name: string;
  email: string;
  passwordHash: string;
  /** Código público curto do cliente (ex.: FDZ7K3Q9P) para o caixa digitar. */
  customerCode?: string;
  documentHash?: string;
  documentEncrypted?: string;
  phoneEncrypted?: string;
  birthDateEncrypted?: string;
  /** "MM-DD" em texto aberto só para achar aniversariantes do dia. */
  birthMonthDay?: string;
  companyId?: ObjectId;
  businessRole?: BusinessRole;
  marketingOptIn: boolean;
  failedLoginCount: number;
  lockedUntil?: Date;
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CompanyDocument {
  _id: ObjectId;
  name: string;
  slug: string;
  documentHash: string;
  documentEncrypted: string;
  category?: string;
  city?: string;
  brandColor?: string;
  webhookUrl?: string;
  webhookSecretEncrypted?: string;
  status: 'active' | 'suspended';
  createdAt: Date;
  updatedAt: Date;
}

export interface RewardModel {
  rewardId: string;
  title: string;
  description?: string;
  stampsCost: number;
  rewardType: RewardType;
  /** Percentual (discountPercent) ou centavos (discountAmount). */
  rewardValue?: number;
}

export interface LoyaltyProgramDocument {
  _id: ObjectId;
  companyId: ObjectId;
  name: string;
  description?: string;
  ruleType: StampRuleType;
  /** Tamanho do cartão (quantos selos aparecem na tela). */
  stampsRequired: number;
  minPurchaseAmountCents: number;
  amountPerStampCents?: number;
  eligibleSkus: string[];
  maxStampsPerPurchase: number;
  stampsExpireInDays?: number;
  rewards: RewardModel[];
  status: ProgramStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface LoyaltyCardDocument {
  _id: ObjectId;
  companyId: ObjectId;
  programId: ObjectId;
  customerId: ObjectId;
  stampsBalance: number;
  lifetimeStamps: number;
  lifetimeRedemptions: number;
  lastStampAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface StampTransactionDocument {
  _id: ObjectId;
  companyId: ObjectId;
  programId: ObjectId;
  cardId: ObjectId;
  customerId: ObjectId;
  transactionType: StampTransactionType;
  /** Positivo para ganho, negativo para saída. */
  quantity: number;
  source: StampSource;
  idempotencyKey: string;
  externalPurchaseId?: string;
  purchaseAmountCents?: number;
  campaignIds?: ObjectId[];
  redemptionId?: ObjectId;
  performedBy?: ObjectId;
  apiKeyId?: ObjectId;
  createdAt: Date;
}

export interface RedemptionDocument {
  _id: ObjectId;
  companyId: ObjectId;
  programId: ObjectId;
  cardId: ObjectId;
  customerId: ObjectId;
  rewardId: string;
  rewardTitle: string;
  stampsCost: number;
  code: string;
  status: RedemptionStatus;
  expiresAt: Date;
  confirmedAt?: Date;
  confirmedBy?: ObjectId;
  createdAt: Date;
}

export interface CampaignDocument {
  _id: ObjectId;
  companyId: ObjectId;
  /** Sem programId = vale para todos os programas da empresa. */
  programId?: ObjectId;
  campaignType: CampaignType;
  title: string;
  message: string;
  bonusStamps: number;
  stampMultiplier: number;
  startsAt: Date;
  endsAt?: Date;
  status: CampaignStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface ApiKeyDocument {
  _id: ObjectId;
  companyId: ObjectId;
  name: string;
  keyId: string;
  secretEncrypted: string;
  scopes: ApiScope[];
  lastUsedAt?: Date;
  revokedAt?: Date;
  createdBy: ObjectId;
  createdAt: Date;
}

export interface RefreshSessionDocument {
  _id: ObjectId;
  userId: ObjectId;
  familyId: ObjectId;
  tokenHash: string;
  expiresAt: Date;
  revokedAt?: Date;
  replacedBy?: ObjectId;
  userAgent?: string;
  createdAt: Date;
}

export interface UsedQrTokenDocument {
  _id: string;
  expiresAt: Date;
}

export interface NotificationDocument {
  _id: ObjectId;
  userId: ObjectId;
  companyId?: ObjectId;
  notificationType: NotificationType;
  title: string;
  message: string;
  readAt?: Date;
  createdAt: Date;
}

export interface AuditLogDocument {
  _id: ObjectId;
  companyId?: ObjectId;
  actorType: 'user' | 'apiKey' | 'system';
  actorId?: ObjectId;
  action: string;
  targetId?: ObjectId;
  metadata?: Record<string, string | number | boolean>;
  ipAddress?: string;
  createdAt: Date;
}

// ---------- Acesso tipado às coleções ----------
const collection = <T extends { _id: unknown }>(name: string) => () => getDatabase().collection<T>(name);

export const collections = {
  users: collection<UserDocument>('users'),
  companies: collection<CompanyDocument>('companies'),
  loyaltyPrograms: collection<LoyaltyProgramDocument>('loyaltyPrograms'),
  loyaltyCards: collection<LoyaltyCardDocument>('loyaltyCards'),
  stampTransactions: collection<StampTransactionDocument>('stampTransactions'),
  redemptions: collection<RedemptionDocument>('redemptions'),
  campaigns: collection<CampaignDocument>('campaigns'),
  apiKeys: collection<ApiKeyDocument>('apiKeys'),
  refreshSessions: collection<RefreshSessionDocument>('refreshSessions'),
  usedQrTokens: collection<UsedQrTokenDocument>('usedQrTokens'),
  notifications: collection<NotificationDocument>('notifications'),
  auditLogs: collection<AuditLogDocument>('auditLogs'),
};
