import type { ReactNode } from 'react';

export function LoadingList({ itemCount = 3 }: { itemCount?: number }) {
  return (
    <div className="stack" role="status" aria-label="Carregando">
      {Array.from({ length: itemCount }, (_, index) => (
        <div key={index} className="skeleton" />
      ))}
    </div>
  );
}

export function Banner({ tone, children }: { tone: 'error' | 'success' | 'info'; children: ReactNode }) {
  return (
    <div className={`banner banner--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

interface EmptyStateProps {
  icon: string;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="card empty-state">
      <span className="empty-state__icon" aria-hidden="true">
        {icon}
      </span>
      <h2 className="card__title">{title}</h2>
      <p className="muted">{description}</p>
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="stack">
      <Banner tone="error">{message}</Banner>
      <button type="button" className="button button--secondary" onClick={onRetry}>
        Tentar de novo
      </button>
    </div>
  );
}
