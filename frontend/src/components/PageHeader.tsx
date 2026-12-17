import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  action?: ReactNode;
}

export function PageHeader({ title, subtitle, showBack = false, action }: PageHeaderProps) {
  const navigate = useNavigate();
  return (
    <header className="row row--between">
      <div className="row">
        {showBack && (
          <button type="button" className="button button--ghost button--small" onClick={() => navigate(-1)} aria-label="Voltar">
            ←
          </button>
        )}
        <div className="page-header">
          <h1 className="page-header__title">{title}</h1>
          {subtitle && <p className="page-header__subtitle">{subtitle}</p>}
        </div>
      </div>
      {action}
    </header>
  );
}
