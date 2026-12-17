import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { EmptyState, ErrorState, LoadingList } from '../../components/Feedback';
import { useApiData } from '../../hooks/useApiData';
import type { Dashboard } from '../../types/api';
import { formatDateTime, transactionLabels } from '../../utils/formatters';

export function CompanyDashboardPage() {
  const { user } = useAuth();
  const isCashier = user?.businessRole === 'cashier';
  const { data, errorMessage, isLoading, reload } = useApiData<Dashboard>(isCashier ? null : '/v1/company/dashboard');

  if (isCashier) return <Navigate to="/empresa/dar-selo" replace />;

  return (
    <div className="page">
      <div className="page-header">
        <p className="muted">{user?.companyName}</p>
        <h1 className="page-header__title">Painel</h1>
        <p className="page-header__subtitle">Últimos 30 dias</p>
      </div>

      {isLoading && <LoadingList itemCount={2} />}
      {errorMessage && <ErrorState message={errorMessage} onRetry={reload} />}

      {data && (
        <>
          <div className="grid-2">
            <div className="card kpi">
              <span className="kpi__value">{data.totals.loyaltyCards}</span>
              <span className="muted">Cartões de clientes</span>
            </div>
            <div className="card kpi">
              <span className="kpi__value">{data.totals.stampsLast30Days}</span>
              <span className="muted">Selos dados</span>
            </div>
            <div className="card kpi">
              <span className="kpi__value">{data.totals.redemptionsLast30Days}</span>
              <span className="muted">Prêmios resgatados</span>
            </div>
            <div className="card kpi">
              <span className="kpi__value">{data.totals.activeCampaigns}</span>
              <span className="muted">Eventos ativos</span>
            </div>
          </div>

          <div className="row">
            <Link to="/empresa/dar-selo" className="button button--primary" style={{ flex: 1 }}>
              Dar selo
            </Link>
            <Link to="/empresa/clientes" className="button button--secondary" style={{ flex: 1 }}>
              Ver clientes
            </Link>
          </div>

          <section className="card">
            <h2 className="card__title">Atividade recente</h2>
            {data.recentActivity.length === 0 ? (
              <EmptyState
                icon="🚀"
                title="Tudo pronto para começar"
                description="Crie seu programa de recompensas e dê o primeiro selo pelo QR do cliente."
                action={
                  <Link to="/empresa/programa" className="button button--primary">
                    Configurar recompensas
                  </Link>
                }
              />
            ) : (
              <ul className="list">
                {data.recentActivity.map((activity) => (
                  <li key={activity.transactionId} className="list__item">
                    <div>
                      <strong>{activity.customerFirstName}</strong>
                      <p className="muted">
                        {transactionLabels[activity.transactionType]} · {formatDateTime(activity.createdAt)}
                      </p>
                    </div>
                    <strong>{activity.quantity > 0 ? `+${activity.quantity}` : activity.quantity}</strong>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
