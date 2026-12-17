import { buildApp } from './app.js';
import { env } from './config/env.js';
import { ensureDatabaseStructure } from './infra/database/indexes.js';
import { connectDatabase, disconnectDatabase } from './infra/database/mongoClient.js';
import { startScheduler } from './jobs/scheduler.js';

async function startServer(): Promise<void> {
  await connectDatabase();
  await ensureDatabaseStructure();

  const app = await buildApp();
  const stopScheduler = startScheduler(app.log);

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'shuttingDown');
    stopScheduler();
    await app.close();
    await disconnectDatabase();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ host: env.host, port: env.port });
}

startServer().catch((error: unknown) => {
  console.error('Falha ao iniciar a API do Fideliz:', error);
  process.exit(1);
});
