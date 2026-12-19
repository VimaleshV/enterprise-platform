import { randomUUID } from 'node:crypto';
import knex, { type Knex } from 'knex';
import { env } from '../config/env.js';

// One shared connection pool for the whole app (MySQL 8 via mysql2).
export const db = knex({
  client: 'mysql2',
  connection: {
    uri: env.DATABASE_URL,
    timezone: 'Z',             // store and read timestamps as UTC
    dateStrings: ['DATE'],     // DATE columns come back as 'YYYY-MM-DD', not a local-midnight Date
    // BOOLEAN is TINYINT(1) in MySQL: return true/false instead of 1/0.
    typeCast(field: { type: string; length: number; string(): string | null }, next: () => unknown) {
      if (field.type === 'TINY' && field.length === 1) {
        const v = field.string();
        return v === null ? null : v === '1';
      }
      return next();
    },
  } as unknown as Knex.MySql2ConnectionConfig, // knex's type omits valid mysql2 options (uri, dateStrings: string[])
  pool: { min: 2, max: 10 },
});

type Q = Knex | Knex.Transaction;

/**
 * MySQL has no RETURNING. Rows use app-generated UUID keys, so we insert with a
 * known id and read the row back (inside the same transaction when one is given).
 */
export async function insertRow<T = any>(q: Q, table: string, row: Record<string, unknown>): Promise<T> {
  const id = (row.id as string) ?? randomUUID();
  await q(table).insert({ ...row, id });
  return q(table).where({ id }).first();
}

/** Updates one row by id and returns the fresh row, or undefined if it doesn't exist. */
export async function updateRow<T = any>(q: Q, table: string, id: string, patch: Record<string, unknown>): Promise<T | undefined> {
  await q(table).where({ id }).update(patch);
  return q(table).where({ id }).first();
}

/**
 * INSERT IGNORE for idempotent event handlers: returns the new id, or null when a
 * unique key (e.g. deal_id) already existed and nothing was inserted.
 */
export async function insertIgnore(q: Q, table: string, row: Record<string, unknown>): Promise<string | null> {
  const id = randomUUID();
  await q(table).insert({ ...row, id }).onConflict().ignore();
  return (await q(table).where({ id }).first('id')) ? id : null;
}

/** JSON columns: mysql2 parses them on MySQL, MariaDB returns a string. Accept both. */
export function fromJson<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  return (typeof value === 'string' ? JSON.parse(value) : value) as T;
}
