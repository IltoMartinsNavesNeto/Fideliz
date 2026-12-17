import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Banner, EmptyState, ErrorState, LoadingList } from '../../components/Feedback';
import { FormField } from '../../components/FormField';
import { CompanyAvatar } from '../../components/LoyaltyVisuals';
import { PageHeader } from '../../components/PageHeader';
import { useApiData } from '../../hooks/useApiData';
import { apiRequest, getErrorMessage } from '../../services/apiClient';
import type { CardSummary, DiscoverCompany } from '../../types/api';

export function DiscoverPage() {
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [joiningProgramId, setJoiningProgramId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchText.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchText]);

  const { data, errorMessage, isLoading, reload } = useApiData<{ companies: DiscoverCompany[] }>(
    `/v1/customer/discover${debouncedSearch ? `?search=${encodeURIComponent(debouncedSearch)}` : ''}`,
  );

  async function handleJoin(programId: string) {
    setJoiningProgramId(programId);
    setActionError(null);
    try {
      const response = await apiRequest<{ card: CardSummary }>('/v1/customer/cards', { method: 'POST', body: { programId } });
      navigate(`/cliente/cartoes/${response.card.cardId}`);
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setJoiningProgramId(null);
    }
  }

  return (
    <div className="page">
      <PageHeader title="Explorar lojas" subtitle="Entre no cartão fidelidade das suas lojas favoritas." />
      <FormField
        label="Buscar loja"
        type="search"
        placeholder="Ex.: padaria, café, barbearia…"
        value={searchText}
        onChange={(event) => setSearchText(event.target.value)}
      />
      {actionError && <Banner tone="error">{actionError}</Banner>}
      {isLoading && <LoadingList />}
      {errorMessage && <ErrorState message={errorMessage} onRetry={reload} />}

      {!isLoading && data?.companies.length === 0 && (
        <EmptyState
          icon="🔎"
          title="Nenhuma loja encontrada"
          description="Tente outro nome. Se sua loja favorita ainda não está aqui, indique o Fideliz para ela!"
        />
      )}

      {data?.companies.map((company) => (
        <article key={company.companyId} className="card">
          <div className="row">
            <CompanyAvatar name={company.name} brandColor={company.brandColor} />
            <div>
              <h2 className="card__title">{company.name}</h2>
              <p className="muted">{[company.category, company.city].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
          {company.programs.map((program) => (
            <div key={program.programId} className="stack" style={{ gap: 'var(--space-2)' }}>
              <strong>{program.name}</strong>
              <p className="muted">
                {program.ruleDescription}
                {program.topReward ? ` · Prêmio: ${program.topReward}` : ''}
              </p>
              <button
                type="button"
                className={`button button--block ${program.joined ? 'button--secondary' : 'button--primary'}`}
                disabled={program.joined || joiningProgramId !== null}
                onClick={() => handleJoin(program.programId)}
              >
                {program.joined ? '✓ Você já participa' : joiningProgramId === program.programId ? 'Entrando…' : 'Quero participar'}
              </button>
            </div>
          ))}
        </article>
      ))}
    </div>
  );
}
