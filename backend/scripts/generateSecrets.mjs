import { randomBytes } from 'node:crypto';

const secrets = {
  JWT_ACCESS_SECRET: randomBytes(64).toString('base64url'),
  QR_TOKEN_SECRET: randomBytes(64).toString('base64url'),
  FIELD_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
};

console.log('# Cole no seu backend/.env (gere valores diferentes para produção):');
for (const [name, value] of Object.entries(secrets)) console.log(`${name}=${value}`);
