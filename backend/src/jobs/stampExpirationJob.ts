import { ObjectId } from 'mongodb';
import { collections } from '../infra/database/collections.js';
import { runInTransaction } from '../infra/database/mongoClient.js';

const batchSize = 500;

/** Zera selos de cartões parados há mais tempo do que a validade definida pela empresa. */
export async function expireInactiveStamps(): Promise<number> {
  const programsWithExpiration = await collections
    .loyaltyPrograms()
    .find({ stampsExpireInDays: { $exists: true }, status: { $ne: 'archived' } }, { projection: { stampsExpireInDays: 1 } })
    .toArray();

  let expiredCards = 0;
  for (const program of programsWithExpiration) {
    const cutoffDate = new Date(Date.now() - (program.stampsExpireInDays ?? 0) * 86_400_000);
    const staleCards = await collections
      .loyaltyCards()
      .find({ programId: program._id, lastStampAt: { $lt: cutoffDate }, stampsBalance: { $gt: 0 } })
      .limit(batchSize)
      .toArray();

    for (const card of staleCards) {
      await runInTransaction(async (session) => {
        const now = new Date();
        const updatedCard = await collections.loyaltyCards().findOneAndUpdate(
          { _id: card._id, lastStampAt: card.lastStampAt, stampsBalance: card.stampsBalance },
          { $set: { stampsBalance: 0, updatedAt: now } },
          { session },
        );
        if (!updatedCard) return;
        await collections.stampTransactions().insertOne(
          {
            _id: new ObjectId(),
            companyId: card.companyId,
            programId: card.programId,
            cardId: card._id,
            customerId: card.customerId,
            transactionType: 'expire',
            quantity: -card.stampsBalance,
            source: 'system',
            idempotencyKey: `expire:${card._id.toHexString()}:${card.lastStampAt?.getTime() ?? 0}`,
            createdAt: now,
          },
          { session },
        );
      });
      expiredCards += 1;
    }
  }
  return expiredCards;
}
