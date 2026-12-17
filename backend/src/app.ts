import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { env } from './config/env.js';
import { getDatabase } from './infra/database/mongoClient.js';
import { authRoutes } from './modules/auth/authRoutes.js';
import { companyRoutes } from './modules/companies/companyRoutes.js';
import { customerRoutes } from './modules/customers/customerRoutes.js';
import { integrationRoutes } from './modules/integrations/integrationRoutes.js';
import { AppError } from './shared/errors/appError.js';
import { registerErrorHandler } from './shared/errors/errorHandler.js';

const forbiddenJsonKeys = new Set(['__proto__', 'constructor', 'prototype']);

/** Bloqueia injeção NoSQL ($where, $gt...) e prototype pollution já na leitura do JSON. */
function parseSafeJson(rawBody: string): unknown {
  return JSON.parse(rawBody, (key, value: unknown) => {
    if (key.startsWith('$') || forbiddenJsonKeys.has(key)) {
      throw new AppError(400, 'invalidPayload', 'Conteúdo inválido.');
    }
    return value;
  });
}

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    trustProxy: env.trustProxy,
    bodyLimit: 100_000,
    genReqId: () => randomUUID(),
    logger: {
      level: env.logLevel,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.headers["x-fideliz-signature"]',
          'res.headers["set-cookie"]',
          '*.password',
          '*.document',
          '*.refreshToken',
          '*.accessToken',
        ],
        censor: '[oculto]',
      },
    },
  });

  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (request, rawBody, done) => {
    const body = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
    request.rawBody = body;
    if (body.trim() === '') return done(null, {});
    try {
      done(null, parseSafeJson(body));
    } catch (error) {
      done(error instanceof AppError ? error : new AppError(400, 'invalidJson', 'JSON inválido.'), undefined);
    }
  });

  await app.register(helmet, { global: true });
  await app.register(cors, {
    origin: env.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['content-type', 'authorization', 'x-fideliz-client'],
    maxAge: 600,
  });
  await app.register(cookie);
  await app.register(rateLimit, { global: true, max: 300, timeWindow: '1 minute' });

  registerErrorHandler(app);

  // Respostas da API nunca ficam em cache (dados pessoais).
  app.addHook('onSend', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
  });

  app.get('/health', async () => {
    await getDatabase().command({ ping: 1 });
    return { status: 'ok' };
  });

  await app.register(authRoutes, { prefix: '/v1/auth' });
  await app.register(customerRoutes, { prefix: '/v1/customer' });
  await app.register(companyRoutes, { prefix: '/v1/company' });
  await app.register(integrationRoutes, { prefix: '/v1/integrations' });

  return app;
}
