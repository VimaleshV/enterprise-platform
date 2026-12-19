import { db } from './db.js';
import { logger } from './logger.js';

export async function audit(userId: string | null, action: string, entity: string, entityId: string, meta: object = {}) {
  try {
    await db('audit_logs').insert({ user_id: userId, action, entity, entity_id: entityId, meta: JSON.stringify(meta) });
  } catch (err) {
    logger.error({ err }, 'audit write failed');
  }
}
