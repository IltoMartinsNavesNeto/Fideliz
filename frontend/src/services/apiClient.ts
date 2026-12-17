import type { SessionResponse, UserProfile } from '../types/api';

export class ApiError extends Error {
  readonly status: number;
  readonly errorCode: string;
  readonly issues: { field: string; message: string }[];

  constructor(status: number, errorCode: string, message: string, issues: { field: string; message: string }[] = []) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
    this.issues = issues;
  }
}

// Access token fica só em memória (nunca em localStorage): some ao fechar o app e não é lido por scripts injetados.
let accessToken: string | null = null;
let refreshInFlight: Promise<UserProfile | null> | null = null;
let onSessionExpired: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function setSessionExpiredHandler(handler: () => void): void {
  onSessionExpired = handler;
}

const clientHeader = { 'x-fideliz-client': 'web' };
const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function requestNewSession(allowRetry: boolean): Promise<UserProfile | null> {
  const response = await fetch('/v1/auth/refresh', { method: 'POST', credentials: 'same-origin', headers: clientHeader });
  if (response.ok) {
    const session = (await response.json()) as SessionResponse;
    accessToken = session.accessToken;
    return session.user;
  }
  const body = (await response.json().catch(() => null)) as { errorCode?: string } | null;
  if (allowRetry && body?.errorCode === 'sessionRotated') {
    await wait(400);
    return requestNewSession(false);
  }
  accessToken = null;
  return null;
}

/** Garante uma única renovação por vez, mesmo com várias chamadas falhando juntas. */
export function refreshSession(): Promise<UserProfile | null> {
  refreshInFlight ??= requestNewSession(true).finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
}

export async function apiRequest<T>(path: string, { method = 'GET', body }: RequestOptions = {}): Promise<T> {
  const send = () =>
    fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        ...clientHeader,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  let response: Response;
  try {
    response = await send();
  } catch {
    throw new ApiError(0, 'networkError', 'Sem conexão. Confira sua internet e tente de novo.');
  }

  if (response.status === 401 && !path.startsWith('/v1/auth/')) {
    const user = await refreshSession();
    if (user) response = await send();
    else onSessionExpired?.();
  }

  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as
    | (T & { errorCode?: string; message?: string; issues?: { field: string; message: string }[] })
    | null;

  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.errorCode ?? 'unknownError',
      data?.message ?? 'Algo deu errado. Tente novamente.',
      data?.issues ?? [],
    );
  }
  return data as T;
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const firstIssue = error.issues[0];
    return firstIssue ? firstIssue.message : error.message;
  }
  return 'Algo deu errado. Tente novamente.';
}
