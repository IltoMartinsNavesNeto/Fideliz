import { ObjectId, type ClientSession } from 'mongodb';
import { collections, type NotificationDocument } from '../../infra/database/collections.js';

type NewNotification = Omit<NotificationDocument, '_id' | 'createdAt' | 'readAt'>;

export async function createNotification(notification: NewNotification, session?: ClientSession): Promise<void> {
  await collections.notifications().insertOne({ _id: new ObjectId(), ...notification, createdAt: new Date() }, { session });
}

export function listRecentNotifications(userId: ObjectId) {
  return collections
    .notifications()
    .find({ userId }, { projection: { userId: 0 } })
    .sort({ createdAt: -1 })
    .limit(30)
    .toArray();
}

export async function markAllNotificationsAsRead(userId: ObjectId): Promise<void> {
  await collections.notifications().updateMany({ userId, readAt: { $exists: false } }, { $set: { readAt: new Date() } });
}
