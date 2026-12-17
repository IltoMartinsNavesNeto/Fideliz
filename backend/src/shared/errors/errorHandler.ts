import type { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { AppError } from './appError.js';

const mongoDuplicateKeyCode = 11000;

function hasNumericCode(error: unknown, code: number): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === code;
}

function getStatusCode(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('statusCode' in error)) return undefined;
  const { statusCode } = error as { statusCode: unknown };
  return typeof statusCode === 'number' ? statusCode : undefined;
}

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: unknown, request, reply) => {
    if (error instanceof ZodError) {
      return reply.status(400).send({
        errorCode: 'validationError',
        message: 'Confira os dados informados.',
        issues: error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })),
      });
    }

    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({ errorCode: error.errorCode, message: error.message });
    }

    if (hasNumericCode(error, mongoDuplicateKeyCode)) {
      return reply.status(409).send({ errorCode: 'alreadyExists', message: 'Esse registro já existe.' });
    }

    const statusCode = getStatusCode(error);
    if (statusCode === 429) {
      return reply.status(429).send({ errorCode: 'tooManyRequests', message: 'Muitas tentativas. Aguarde um minuto.' });
    }
    if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) {
      return reply.status(statusCode).send({ errorCode: 'badRequest', message: 'Requisição inválida.' });
    }

    request.log.error({ err: error }, 'unhandledError');
    return reply.status(500).send({ errorCode: 'internalError', message: 'Algo deu errado do nosso lado. Tente novamente.' });
  });

  app.setNotFoundHandler((_request, reply) => {
    reply.status(404).send({ errorCode: 'routeNotFound', message: 'Rota não encontrada.' });
  });
}
