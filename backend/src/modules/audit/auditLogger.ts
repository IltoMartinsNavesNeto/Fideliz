import { ObjectId } from 'mongodb';
import { collections, type AuditLogDocument } from '../../infra/database/collections.js';

type AuditEntry = Omit<AuditLogDocument, '_id' | 'createdAt'>;

/** Auditoria nunca pode derrubar a operação principal. */
export function recordAudit(entry: AuditEntry): void {
  collections
    .auditLogs()
    .insertOne({ _id: new ObjectId(), ...entry, createdAt: new Date() })
    .catch(() => undefined);
}
