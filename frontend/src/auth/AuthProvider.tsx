import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiRequest, refreshSession, setAccessToken, setSessionExpiredHandler } from '../services/apiClient';
import type { AccountType, SessionResponse, UserProfile } from '../types/api';

interface AuthContextValue {
  user: UserProfile | null;
  isRestoringSession: boolean;
  signIn: (email: string, password: string, accountType: AccountType) => Promise<UserProfile>;
  startSession: (session: SessionResponse) => UserProfile;
  updateUser: (user: UserProfile) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState(true);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setAccessToken(null);
      setUser(null);
    });
    refreshSession()
      .then(setUser)
      .finally(() => setIsRestoringSession(false));
  }, []);

  const startSession = useCallback((session: SessionResponse) => {
    setAccessToken(session.accessToken);
    setUser(session.user);
    return session.user;
  }, []);

  const signIn = useCallback(
    async (email: string, password: string, accountType: AccountType) => {
      const session = await apiRequest<SessionResponse>('/v1/auth/login', { method: 'POST', body: { email, password, accountType } });
      return startSession(session);
    },
    [startSession],
  );

  const signOut = useCallback(async () => {
    await apiRequest('/v1/auth/logout', { method: 'POST' }).catch(() => undefined);
    setAccessToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, isRestoringSession, signIn, startSession, updateUser: setUser, signOut }),
    [user, isRestoringSession, signIn, startSession, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth precisa estar dentro de <AuthProvider>.');
  return context;
}
