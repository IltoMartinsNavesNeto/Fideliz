import { randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import { env } from '../../config/env.js';

const issuer = 'fideliz-api';
const accessAudience = 'fideliz-app';
const qrAudience = 'fideliz-qr';
const qrTokenTtlSeconds = 90;

const accessKey = new TextEncoder().encode(env.jwtAccessSecret);
const qrKey = new TextEncoder().encode(env.qrTokenSecret);

const accessClaimsSchema = z.object({
  sub: z.string().regex(/^[a-f\d]{24}$/i),
  accountType: z.enum(['customer', 'business']),
  companyId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  businessRole: z.enum(['owner', 'manager', 'cashier']).optional(),
});

export interface AccessTokenClaims {
  userId: string;
  accountType: 'customer' | 'business';
  companyId?: string;
  businessRole?: 'owner' | 'manager' | 'cashier';
}

export function signAccessToken(claims: AccessTokenClaims): Promise<string> {
  return new SignJWT({ accountType: claims.accountType, companyId: claims.companyId, businessRole: claims.businessRole })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(claims.userId)
    .setIssuer(issuer)
    .setAudience(accessAudience)
    .setIssuedAt()
    .setExpirationTime(`${env.accessTokenTtlSeconds}s`)
    .sign(accessKey);
}

export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  const { payload } = await jwtVerify(token, accessKey, { issuer, audience: accessAudience, algorithms: ['HS256'] });
  const claims = accessClaimsSchema.parse(payload);
  return { userId: claims.sub, accountType: claims.accountType, companyId: claims.companyId, businessRole: claims.businessRole };
}

export interface QrTokenPayload {
  customerId: string;
  tokenId: string;
  expiresAt: Date;
}

/** QR de uso único e curta duração: print do QR não serve depois de 90s. */
export async function signQrToken(customerId: string): Promise<{ qrToken: string; expiresInSeconds: number }> {
  const qrToken = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(customerId)
    .setJti(randomUUID())
    .setIssuer(issuer)
    .setAudience(qrAudience)
    .setIssuedAt()
    .setExpirationTime(`${qrTokenTtlSeconds}s`)
    .sign(qrKey);
  return { qrToken, expiresInSeconds: qrTokenTtlSeconds };
}

export async function verifyQrToken(qrToken: string): Promise<QrTokenPayload> {
  const { payload } = await jwtVerify(qrToken, qrKey, { issuer, audience: qrAudience, algorithms: ['HS256'] });
  if (!payload.sub || !payload.jti || !payload.exp) throw new Error('QR inválido.');
  return { customerId: payload.sub, tokenId: payload.jti, expiresAt: new Date(payload.exp * 1000) };
}
