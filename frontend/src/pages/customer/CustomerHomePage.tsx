import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { EmptyState, ErrorState, LoadingList } from '../../components/Feedback';
import { CompanyAvatar, ProgressBar } from '../../components/LoyaltyVisuals';
import { useApiData } from '../../hooks/useApiData';
import type { CardSummary } from '../../types/api';

const allCompanies = 'all';

export function CustomerHomePage() {
  const { user } = useAuth();
  const { data, errorMessage, isLoading, reload } = useApiData<{ cards: CardSummary[] }>('/v1/customer/cards');
  const [selectedCompanyId, setSelectedCompanyId] = useState(allCompanies);

  const cards = data?.cards ?? [];
  const companies = useMemo(
    () => [...new Map(cards.map((card) => [card.companyId, card.companyName])).entries()],
    [cards],
  );
  const visibleCards = selectedCompanyId === allCompanies ? cards : cards.filter((card) => card.companyId === selectedCompanyId);
  const firstName = user?.name.split(' ')[0] ?? '';

  return (
    <div className="page">
      <div className="page-header">
        <p className="muted">Olá, {firstName} 👋</p>
        <h1 className="page-header__title">Meus cartões</h1>
      </div>

      {companies.length > 1 && (
        <div className="row" style={{ overflowX: 'auto', paddingBottom: 4 }} role="group" aria-label="Filtrar por empresa">
          {[[allCompanies, 'Todas'] as const, ...companies].map(([companyId, companyName]) => (
            <button
              key={companyId}
              type="button"
              className={`button button--small ${selectedCompanyId === companyId ? 'button--primary' : 'button--secondary'}`}
              aria-pressed={selectedCompanyId === companyId}
              onClick={() => setSelectedCompanyId(companyId)}
              style={{ flexShrink: 0 }}
            >
              {companyName}
            </button>
          ))}
        </div>
      )}

      {isLoading && <LoadingList />}
      {errorMessage && <ErrorState message={errorMessage} onRetry={reload} />}

      {!isLoading && !errorMessage && cards.length === 0 && (
        <EmptyState
          icon="💳"
          title="Você ainda não tem cartões"
          description="Encontre suas lojas favoritas e comece a juntar selos."
          action={
            <Link to="/cliente/explorar" className="button button--primary">
              Explorar lojas
            </Link>
          }
        />
      )}

      {visibleCards.map((card) => (
        <Link key={card.cardId} to={`/cliente/cartoes/${card.cardId}`} className="card card--link">
          <div className="row">
            <CompanyAvatar name={card.companyName} brandColor={card.brandColor} />
            <div style={{ flex: 1 }}>
              <p className="card__title">{card.companyName}</p>
              <p className="muted">{card.programName}</p>
            </div>
            <strong>
              {card.stampsBalance}/{card.stampsRequired}
            </strong>
          </div>
          <ProgressBar value={card.stampsBalance} max={card.stampsRequired} />
          {card.nextReward &&
            (card.nextReward.stampsMissing === 0 ? (
              <span className="badge badge--accent">🎁 Prêmio disponível: {card.nextReward.title}</span>
            ) : (
              <p className="muted">
                Faltam <strong>{card.nextReward.stampsMissing}</strong> selo(s) para: {card.nextReward.title}
              </p>
            ))}
          {card.programStatus === 'paused' && <span className="badge">Programa pausado pela loja</span>}
        </Link>
      ))}
    </div>
  );
}
