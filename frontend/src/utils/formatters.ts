import type { CampaignType, RewardType, RuleType, TransactionType } from '../types/api';

export const formatMoney = (cents: number): string =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** "25,90" → 2590 */
export function parseMoneyToCents(value: string): number | undefined {
  const normalized = value.replace(/[^\d,.]/g, '').replace(/\./g, '').replace(',', '.');
  if (!normalized) return undefined;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? Math.round(amount * 100) : undefined;
}

export const formatDateTime = (isoDate: string): string =>
  new Date(isoDate).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export const formatDate = (isoDate: string): string =>
  new Date(isoDate).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });

export const getInitials = (name: string): string =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

export const transactionLabels: Record<TransactionType, string> = {
  earn: 'Selo(s) ganho(s)',
  bonus: 'Bônus',
  redeem: 'Prêmio resgatado',
  reversal: 'Compra estornada',
  expire: 'Selos expirados',
};

export const ruleTypeLabels: Record<RuleType, string> = {
  perPurchase: '1 selo por compra',
  perAmount: '1 selo a cada X reais',
  perProduct: '1 selo por produto participante',
};

export const rewardTypeLabels: Record<RewardType, string> = {
  freeProduct: 'Produto grátis',
  discountPercent: 'Desconto em %',
  discountAmount: 'Desconto em R$',
  gift: 'Brinde',
};

export const campaignTypeLabels: Record<CampaignType, { label: string; icon: string; hint: string }> = {
  welcome: { label: 'Boas-vindas', icon: '👋', hint: 'Selos de presente quando o cliente entra no programa.' },
  birthday: { label: 'Aniversário', icon: '🎂', hint: 'Selos de presente no dia do aniversário (1x por ano).' },
  doubleStamps: { label: 'Selo em dobro', icon: '✖️', hint: 'Multiplica os selos das compras no período.' },
  bonusStamps: { label: 'Selo bônus', icon: '➕', hint: 'Soma selos extras em cada compra no período.' },
  marketing: { label: 'Ação de marketing', icon: '📣', hint: 'Mensagem que aparece em Novidades para seus clientes.' },
};
