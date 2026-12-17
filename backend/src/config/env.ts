import { existsSync } from 'node:fs';
import { z } from 'zod';

if (existsSync('.env')) process.loadEnvFile('.env');

const base64Key32 = z
  .string()
  .refine((value) => Buffer.from(value, 'base64').length === 32, 'precisa ser uma chave de 32 bytes em base64');

const booleanFlag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const envSchema = z.object({
  nodeEnv: z.enum(['development', 'test', 'production']).default('development'),
  host: z.string().default('127.0.0.1'),
  port: z.coerce.number().int().positive().default(3333),
  logLevel: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  trustProxy: booleanFlag,
  mongoUri: z.string().min(1),
  mongoDbName: z.string().min(1).default('fideliz'),
  corsOrigins: z
    .string()
    .default('http://localhost:5173')
    .transform((value) => value.split(',').map((origin) => origin.trim()).filter(Boolean)),
  appTimeZone: z.string().default('America/Sao_Paulo'),
  accessTokenTtlSeconds: z.coerce.number().int().min(60).max(3600).default(900),
  refreshTokenTtlDays: z.coerce.number().int().min(1).max(90).default(30),
  jwtAccessSecret: z.string().min(64, 'use `npm run secrets` para gerar'),
  qrTokenSecret: z.string().min(64, 'use `npm run secrets` para gerar'),
  fieldEncryptionKey: base64Key32,
  blindIndexKey: base64Key32,
});

const parsedEnv = envSchema.safeParse({
  nodeEnv: process.env.NODE_ENV,
  host: process.env.HOST,
  port: process.env.PORT,
  logLevel: process.env.LOG_LEVEL,
  trustProxy: process.env.TRUST_PROXY,
  mongoUri: process.env.MONGO_URI,
  mongoDbName: process.env.MONGO_DB_NAME,
  corsOrigins: process.env.CORS_ORIGINS,
  appTimeZone: process.env.APP_TIME_ZONE,
  accessTokenTtlSeconds: process.env.ACCESS_TOKEN_TTL_SECONDS,
  refreshTokenTtlDays: process.env.REFRESH_TOKEN_TTL_DAYS,
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET,
  qrTokenSecret: process.env.QR_TOKEN_SECRET,
  fieldEncryptionKey: process.env.FIELD_ENCRYPTION_KEY,
  blindIndexKey: process.env.BLIND_INDEX_KEY,
});

if (!parsedEnv.success) {
  const problems = parsedEnv.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`);
  console.error(`Configuração inválida no .env:\n${problems.join('\n')}`);
  process.exit(1);
}

export const env = parsedEnv.data;
export const isProduction = env.nodeEnv === 'production';
