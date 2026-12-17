/** A empresa vê só o necessário do cliente (minimização de dados — LGPD). */
export const getFirstName = (fullName: string): string => fullName.trim().split(/\s+/)[0] ?? '';

export function maskEmail(email: string): string {
  const [localPart = '', domain = ''] = email.split('@');
  const visibleStart = localPart.slice(0, 2);
  return `${visibleStart}${'*'.repeat(Math.max(localPart.length - 2, 3))}@${domain}`;
}
