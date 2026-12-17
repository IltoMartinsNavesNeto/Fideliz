import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ObjectId } from 'mongodb';
import { env, isProduction } from '../../config/env.js';
import { forbidden, unauthorized } from '../../shared/errors/appError.js';
import { requireAuthenticated } from '../../shared/http/authGuard.js';
import { loginSchema, registerBusinessSchema, registerCustomerSchema } from './authSchemas.js';
import {
  getProfile,
  login,
  logout,
  refreshSession,
  registerBusiness,
  registerCustomer,
  type AuthResult,
  type SessionMetadata,
} from './authService.js';

const refreshCookieName = 'fdz_refresh';
const refreshCookieOptions: CookieSerializeOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict',
  path: '/v1/auth',
  maxAge: env.refreshTokenTtlDays * 24 * 60 * 60,
};
const strictRateLimit = { rateLimit: { max: 10, timeWindow: '1 minute' } };

const getMetadata = (request: FastifyRequest): SessionMetadata => ({
  userAgent: request.headers['user-agent'],
  ipAddress: request.ip,
});

/** Junto com SameSite=Strict, bloqueia CSRF: outro site não consegue mandar esse header. */
function requireWebClientHeader(request: FastifyRequest): void {
  if (request.headers['x-fideliz-client'] !== 'web') throw forbidden();
}

function sendSession(reply: FastifyReply, result: AuthResult, statusCode = 200) {
  reply.setCookie(refreshCookieName, result.refreshToken, refreshCookieOptions);
  return reply.status(statusCode).send({
    accessToken: result.accessToken,
    expiresInSeconds: env.accessTokenTtlSeconds,
    user: result.user,
  });
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/customers/register', { config: strictRateLimit }, async (request, reply) => {
    const input = registerCustomerSchema.parse(request.body);
    return sendSession(reply, await registerCustomer(input, getMetadata(request)), 201);
  });

  app.post('/companies/register', { config: strictRateLimit }, async (request, reply) => {
    const input = registerBusinessSchema.parse(request.body);
    return sendSession(reply, await registerBusiness(input, getMetadata(request)), 201);
  });

  app.post('/login', { config: strictRateLimit }, async (request, reply) => {
    const input = loginSchema.parse(request.body);
    return sendSession(reply, await login(input, getMetadata(request)));
  });

  app.post('/refresh', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    requireWebClientHeader(request);
    const refreshToken = request.cookies[refreshCookieName];
    if (!refreshToken) throw unauthorized();
    return sendSession(reply, await refreshSession(refreshToken, getMetadata(request)));
  });

  app.post('/logout', async (request, reply) => {
    requireWebClientHeader(request);
    const refreshToken = request.cookies[refreshCookieName];
    if (refreshToken) await logout(refreshToken);
    reply.clearCookie(refreshCookieName, { path: refreshCookieOptions.path });
    return reply.status(204).send();
  });

  app.get('/me', { preHandler: requireAuthenticated }, async (request) => {
    if (!request.auth) throw unauthorized();
    return { user: await getProfile(new ObjectId(request.auth.userId)) };
  });
}
