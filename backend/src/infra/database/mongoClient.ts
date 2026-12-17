import { MongoClient, type ClientSession, type Db } from 'mongodb';
import { env } from '../../config/env.js';

export const mongoClient = new MongoClient(env.mongoUri, {
  appName: 'fideliz-api',
  maxPoolSize: 50,
  minPoolSize: 2,
  serverSelectionTimeoutMS: 5000,
  retryWrites: true,
  writeConcern: { w: 'majority' },
});

let database: Db | undefined;

export async function connectDatabase(): Promise<Db> {
  await mongoClient.connect();
  database = mongoClient.db(env.mongoDbName);
  return database;
}

export function getDatabase(): Db {
  if (!database) throw new Error('Banco de dados ainda não conectado.');
  return database;
}

export async function disconnectDatabase(): Promise<void> {
  await mongoClient.close();
}

/** Executa operações que mexem em saldo de forma atômica (exige replica set). */
export async function runInTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = mongoClient.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(
      async () => {
        result = await work(session);
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
    );
    return result as T;
  } finally {
    await session.endSession();
  }
}
