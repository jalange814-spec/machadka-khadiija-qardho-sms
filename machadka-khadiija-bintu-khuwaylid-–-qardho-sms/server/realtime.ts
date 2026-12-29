/**
 * Neon Realtime: live "something changed" signal for support tickets.
 *
 * Replaces the 15-second ticket polling. The live query returns only a
 * fingerprint (md5) of the tickets collection, never ticket contents, so it is
 * safe to give to any signed-in user. When the fingerprint changes, the browser
 * re-fetches GET /api/tickets, which keeps applying the per-role filtering.
 *
 * Secrets: NEON_REALTIME_SECRET stays on the server (it can seal any query).
 * The browser gets NEON_REALTIME_URL and a short-lived sealed query from
 * POST /api/realtime/tickets.
 */

import './env.ts';
import { currentSchema, DEFAULT_SCHEMA } from './pg.ts';
import { createRealtime, rawSql } from '@neon/realtime/server';

function databaseName(): string {
  try {
    return new URL(process.env.DATABASE_URL || '').pathname.replace(/^\//, '') || 'neondb';
  } catch {
    return 'neondb';
  }
}

export const realtimeEnabled = Boolean(process.env.NEON_REALTIME_SECRET && process.env.NEON_REALTIME_URL);
export const realtimeUrl = process.env.NEON_REALTIME_URL || '';

const realtime = realtimeEnabled
  ? createRealtime({ secret: process.env.NEON_REALTIME_SECRET!, db: databaseName() })
  : null;

export interface TicketsVersionRow {
  key: string;
  version: string;
}

/** Read-only, deterministic, keyed by the kv_store primary key. */
export function ticketsVersionQuery() {
  const schema = currentSchema(); // magaca waxaa hubiyay runInSchema
  const table = schema === DEFAULT_SCHEMA ? 'kv_store' : `"${schema}".kv_store`;
  return rawSql<TicketsVersionRow>(`SELECT key, md5(value) AS version FROM ${table} WHERE key = 'tickets'`);
}

export async function sealTicketsVersion() {
  if (!realtime) throw new Error('Neon Realtime is not configured (NEON_REALTIME_* variables missing).');
  return realtime.seal({ query: ticketsVersionQuery() });
}
