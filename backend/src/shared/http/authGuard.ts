import type { FastifyRequest } from 'fastify';
import { ObjectId } from 'mongodb';
import type { BusinessRole } from '../../infra/database/collections.js';
import { forbidden, unauthorized } from '../errors/appError.js';
import { verifyAccessToken, type AccessTokenClaims } from '../security/tokenService.js';

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AccessTokenClaims;
  }
}

async function authenticate(request: FastifyRequest): Promise<AccessTokenClaims> {
  const authorizationHeader = request.headers.authorization;
  if (!authorizationHeader?.startsWith('Bearer ')) throw unauthorized();
  try {
    request.auth = await verifyAccessToken(authorizationHeader.slice('Bearer '.length));
    return request.auth;
  } catch {
    throw unauthorized();
  }
}

export async function requireAuthenticated(request: FastifyRequest): Promise<void> {
  await authenticate(request);
}

export async function requireCustomer(request: FastifyRequest): Promise<void> {
  const claims = await authenticate(request);
  if (claims.accountType !== 'customer') throw forbidden();
}

export function requireBusiness(...allowedRoles: BusinessRole[]) {
  return async (request: FastifyRequest): Promise<void> => {
    const claims = await authenticate(request);
    if (claims.accountType !== 'business' || !claims.companyId || !claims.businessRole) throw forbidden();
    if (allowedRoles.length > 0 && !allowedRoles.includes(claims.businessRole)) throw forbidden();
  };
}

export function getCustomerId(request: FastifyRequest): ObjectId {
  if (!request.auth || request.auth.accountType !== 'customer') throw unauthorized();
  return new ObjectId(request.auth.userId);
}

export interface BusinessContext {
  userId: ObjectId;
  companyId: ObjectId;
  businessRole: BusinessRole;
}

/** O companyId vem SEMPRE do token, nunca do body: isolamento entre empresas. */
export function getBusinessContext(request: FastifyRequest): BusinessContext {
  const claims = request.auth;
  if (!claims?.companyId || !claims.businessRole) throw unauthorized();
  return { userId: new ObjectId(claims.userId), companyId: new ObjectId(claims.companyId), businessRole: claims.businessRole };
}
