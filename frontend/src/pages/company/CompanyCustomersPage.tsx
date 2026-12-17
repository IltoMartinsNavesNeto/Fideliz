import { useState } from 'react';
import { EmptyState, ErrorState, LoadingList } from '../../components/Feedback';
import { PageHeader } from '../../components/PageHeader';
import { useApiData } from '../../hooks/useApiData';
import type { CompanyCustomer } from '../../types/api';
import { formatDate } from '../../utils/formatters';

const pageSize = 20;

export function CompanyCustomersPage() {
  const [page, setPage] = useState(1);
  const { data, errorMessage, isLoading, reload } = useApiData<{ customers: CompanyCustomer[] }>(
    `/v1/company/customers?page=${page}&pageSize=${pageSize}`,
  );
  const customers = data?.customers ?? [];

  return (
    <div className="page">
      <PageHeader title="Clientes" subtitle="Por privacidade, você vê só o primeiro nome e o e-mail mascarado." showBack />
      {isLoading && <LoadingList />}
      {errorMessage && <ErrorState message={errorMessage} onRetry={reload} />}
      {!isLoading && customers.length === 0 && page === 1 && (
        <EmptyState icon="👥" title="Nenhum cliente ainda" description="Assim que você der o primeiro selo, o cliente aparece aqui." />
      )}

      {customers.length > 0 && (
        <div className="card">
          <ul className="list">
            {customers.map((customer) => (
              <li key={customer.cardId} className="list__item">
                <div>
                  <strong>{customer.customerFirstName}</strong>
                  <p className="muted">
                    {customer.maskedEmail} · {customer.programName}
                  </p>
                  <p className="muted">
                    {customer.lifetimeStamps} selos no total · {customer.lifetimeRedemptions} prêmio(s)
                    {customer.lastStampAt ? ` · último em ${formatDate(customer.lastStampAt)}` : ''}
                  </p>
                </div>
                <span className="badge">{customer.stampsBalance} selos</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="row row--between">
        <button type="button" className="button button--secondary button--small" disabled={page === 1} onClick={() => setPage((current) => current - 1)}>
          ← Anterior
        </button>
        <span className="muted">Página {page}</span>
        <button
          type="button"
          className="button button--secondary button--small"
          disabled={customers.length < pageSize}
          onClick={() => setPage((current) => current + 1)}
        >
          Próxima →
        </button>
      </div>
    </div>
  );
}
