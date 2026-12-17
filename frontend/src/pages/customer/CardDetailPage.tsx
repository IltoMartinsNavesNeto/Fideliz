import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Banner, ErrorState, LoadingList } from '../../components/Feedback';
import { CompanyAvatar, StampGrid } from '../../components/LoyaltyVisuals';
import { PageHeader } from '../../components/PageHeader';
import { useApiData } from '../../hooks/useApiData';
import { apiRequest, getErrorMessage } from '../../services/apiClient';
import type { CardDetail, Redemption } from '../../types/api';
import { formatDateTime, transactionLabels } from '../../utils/formatters';

export function CardDetailPage() {
  const { cardId } = useParams();
  const { data, errorMessage, isLoading, reload } = useApiData<CardDetail>(`/v1/customer/cards/${cardId}`);
  const [activeRedemption, setActiveRedemption] = useState<Redemption | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [redeemingRewardId, setRedeemingRewardId] = useState<string | null>(null);

  async function handleRedeem(rewardId: string, rewardTitle: string) {
    const confirmed = window.confirm(`Gerar código para resgatar "${rewardTitle}"? Os selos só saem quando o caixa confirmar.`);
    if (!confirmed) return;
    setRedeemingRewardId(rewardId);
    setActionError(null);
    try {
      const response = await apiRequest<{ redemption: Redemption }>('/v1/customer/redemptions', {
        method: 'POST',
        body: { cardId, rewardId },
      });
      setActiveRedemption(response.redemption);
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setRedeemingRewardId(null);
    }
  }

  if (isLoading) return <div className="page"><LoadingList /></div>;
  if (errorMessage || !data) return <div className="page"><ErrorState message={errorMessage ?? 'Cartão não encontrado.'} onRetry={reload} /></div>;

  const { card, rewards, transactions } = data;
  const redemptionToShow = activeRedemption ?? data.pendingRedemption;

  return (
    <div className="page">
      <PageHeader title={card.companyName} subtitle={card.programName} showBack />

      {redemptionToShow && (
        <div className="card" style={{ border: '2px solid var(--color-accent)' }}>
          <p className="card__title">Mostre este código no caixa</p>
          <p className="code-display" aria-label={`Código ${redemptionToShow.code.split('').join(' ')}`}>
            {redemptionToShow.code}
          </p>
          <p className="muted" style={{ textAlign: 'center' }}>
            {redemptionToShow.rewardTitle} · válido até {formatDateTime(redemptionToShow.expiresAt)}
          </p>
        </div>
      )}

      <div className="card">
        <div className="row">
          <CompanyAvatar name={card.companyName} brandColor={card.brandColor} />
          <div>
            <p className="card__title">
              {card.stampsBalance} de {card.stampsRequired} selos
            </p>
            {card.nextReward && card.nextReward.stampsMissing > 0 && (
              <p className="muted">
                Faltam {card.nextReward.stampsMissing} para: {card.nextReward.title}
              </p>
            )}
          </div>
        </div>
        <StampGrid
          stampsBalance={card.stampsBalance}
          stampsRequired={card.stampsRequired}
          rewardPositions={rewards.map((reward) => reward.stampsCost)}
        />
        {data.programDescription && <p className="muted">{data.programDescription}</p>}
        {data.stampsExpireInDays && (
          <p className="muted">⏳ Os selos expiram se você ficar {data.stampsExpireInDays} dias sem comprar.</p>
        )}
        <Link to="/cliente/meu-qr" className="button button--primary button--block">
          Mostrar meu QR para ganhar selo
        </Link>
      </div>

      <section className="card">
        <h2 className="card__title">Prêmios</h2>
        {actionError && <Banner tone="error">{actionError}</Banner>}
        <ul className="list">
          {rewards.map((reward) => (
            <li key={reward.rewardId} className="list__item">
              <div>
                <strong>{reward.title}</strong>
                <p className="muted">{reward.stampsCost} selos</p>
              </div>
              <button
                type="button"
                className={`button button--small ${reward.canRedeem ? 'button--accent' : 'button--secondary'}`}
                disabled={!reward.canRedeem || redeemingRewardId !== null}
                onClick={() => handleRedeem(reward.rewardId, reward.title)}
              >
                {reward.canRedeem ? 'Resgatar' : `Faltam ${reward.stampsCost - card.stampsBalance}`}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2 className="card__title">Histórico</h2>
        {transactions.length === 0 ? (
          <p className="muted">Nenhuma movimentação ainda.</p>
        ) : (
          <ul className="list">
            {transactions.map((transaction) => (
              <li key={transaction.transactionId} className="list__item">
                <div>
                  <strong>{transactionLabels[transaction.transactionType]}</strong>
                  <p className="muted">{formatDateTime(transaction.createdAt)}</p>
                </div>
                <strong style={{ color: transaction.quantity > 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                  {transaction.quantity > 0 ? `+${transaction.quantity}` : transaction.quantity}
                </strong>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
