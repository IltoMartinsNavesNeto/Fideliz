import { useEffect } from 'react';
import { EmptyState, ErrorState, LoadingList } from '../../components/Feedback';
import { PageHeader } from '../../components/PageHeader';
import { useApiData } from '../../hooks/useApiData';
import { apiRequest } from '../../services/apiClient';
import type { FeedResponse } from '../../types/api';
import { campaignTypeLabels, formatDate, formatDateTime } from '../../utils/formatters';

export function FeedPage() {
  const { data, errorMessage, isLoading, reload } = useApiData<FeedResponse>('/v1/customer/feed');

  useEffect(() => {
    if (data?.notifications.some((notification) => !notification.isRead)) {
      void apiRequest('/v1/customer/notifications/read-all', { method: 'POST' }).catch(() => undefined);
    }
  }, [data]);

  const isEmpty = data && data.notifications.length === 0 && data.campaigns.length === 0;

  return (
    <div className="page">
      <PageHeader title="Novidades" subtitle="Promoções das suas lojas e avisos dos seus cartões." />
      {isLoading && <LoadingList />}
      {errorMessage && <ErrorState message={errorMessage} onRetry={reload} />}
      {isEmpty && <EmptyState icon="🔔" title="Tudo tranquilo por aqui" description="Quando suas lojas criarem promoções, elas aparecem aqui." />}

      {data && data.campaigns.length > 0 && (
        <section className="stack">
          <h2 className="card__title">Promoções ativas</h2>
          {data.campaigns.map((campaign) => (
            <article key={campaign.campaignId} className="card">
              <span className="badge badge--accent">
                {campaignTypeLabels[campaign.campaignType].icon} {campaignTypeLabels[campaign.campaignType].label}
              </span>
              <h3 className="card__title">{campaign.title}</h3>
              <p>{campaign.message}</p>
              <p className="muted">
                {campaign.companyName}
                {campaign.endsAt ? ` · até ${formatDate(campaign.endsAt)}` : ''}
              </p>
            </article>
          ))}
        </section>
      )}

      {data && data.notifications.length > 0 && (
        <section className="card">
          <h2 className="card__title">Avisos</h2>
          <ul className="list">
            {data.notifications.map((notification) => (
              <li key={notification.notificationId} className="list__item" style={{ alignItems: 'flex-start' }}>
                <div>
                  <strong>
                    {!notification.isRead && <span className="badge" style={{ marginRight: 6 }}>Novo</span>}
                    {notification.title}
                  </strong>
                  <p className="muted">{notification.message}</p>
                </div>
                <span className="muted" style={{ whiteSpace: 'nowrap' }}>
                  {formatDateTime(notification.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
