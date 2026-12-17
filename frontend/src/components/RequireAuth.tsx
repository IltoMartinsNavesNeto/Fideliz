import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import type { AccountType } from '../types/api';
import { LoadingList } from './Feedback';

interface RequireAuthProps {
  accountType: AccountType;
  children: ReactNode;
}

export function RequireAuth({ accountType, children }: RequireAuthProps) {
  const { user, isRestoringSession } = useAuth();

  if (isRestoringSession) {
    return (
      <div className="page">
        <LoadingList />
      </div>
    );
  }
  if (!user) return <Navigate to={`/entrar?tipo=${accountType === 'business' ? 'empresa' : 'cliente'}`} replace />;
  if (user.accountType !== accountType) return <Navigate to={user.accountType === 'business' ? '/empresa' : '/cliente'} replace />;
  return <>{children}</>;
}
