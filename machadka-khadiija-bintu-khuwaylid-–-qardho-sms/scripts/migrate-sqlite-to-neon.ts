/**
 * One-time copy of the SQLite database into Neon Postgres.
 *
 *   node scripts/migrate-sqlite-to-neon.ts [path/to/machadka.sqlite] [--replace]
 *
 * - Creates the schema (direct connection), then copies every row of the 7 tables
 *   in ONE transaction: either everything lands or nothing does.
 * - Refuses to run when the Neon tables already hold data, unless --replace is
 *   given (then they are emptied first, inside the same transaction).
 * - Afterwards it compares row counts and a checksum of every table between
 *   SQLite and Postgres, and exits non-zero if anything differs.
 * - The SQLite file is opened read-only and is never changed.
 */

import dotenv from 'dotenv';
dotenv.config({ path: ['.env.local', '.env'], quiet: true });

import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { pool } from '../server/pg.ts';
import { initSchema } from '../server/db.ts';

const TABLES = [
  'students',
  'user_accounts',
  'audit_logs',
  'kv_store',
  'staff_attendance',
  'exam_card_batches',
  'exam_cards',
] as const;

const args = process.argv.slice(2);
const replace = args.includes('--replace');
const sqlitePath = path.resolve(args.find((a) => !a.startsWith('--')) || 'data/machadka.sqlite');

if (!fs.existsSync(sqlitePath)) {
  console.error(`SQLite file not found: ${sqlitePath}`);
  process.exit(1);
}

const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
const pgIdent = (c: string) => (c.toLowerCase() === 'user' ? '"user"' : c.toLowerCase());

function sqliteColumns(table: string): string[] {
  return (sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
}

/** Order-independent checksum of rows, comparing values as text. */
function checksum(rows: Record<string, unknown>[], cols: string[]): string {
  const lines = rows
    .map((r) => cols.map((c) => (r[c] === null || r[c] === undefined ? '\u0000' : String(r[c]))).join('\u0001'))
    .sort();
  return crypto.createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);
}

async function main() {
  console.log(`Source: ${sqlitePath}`);
  console.log('Creating schema on Neon (direct connection)...');
  await initSchema();

  const client = await pool.connect();
  try {
    const existing: Record<string, number> = {};
    for (const t of TABLES) {
      existing[t] = Number((await client.query(`SELECT COUNT(*) AS n FROM ${t}`)).rows[0].n);
    }
    const nonEmpty = TABLES.filter((t) => existing[t] > 0);
    if (nonEmpty.length && !replace) {
      console.error(
        `Neon already has data in: ${nonEmpty.map((t) => `${t} (${existing[t]})`).join(', ')}.\n` +
          'Nothing was copied. Re-run with --replace to empty these tables and copy again.'
      );
      process.exitCode = 1;
      return;
    }

    await client.query('BEGIN');
    try {
      if (replace) await client.query(`TRUNCATE ${TABLES.join(', ')}`);

      for (const table of TABLES) {
        const cols = sqliteColumns(table);
        const rows = sqlite.prepare(`SELECT * FROM ${table}`).all() as Record<string, unknown>[];
        const colList = cols.map(pgIdent).join(', ');
        // Keep each statement well under Postgres' 65535-parameter limit.
        const chunk = Math.max(1, Math.floor(30000 / cols.length));
        for (let i = 0; i < rows.length; i += chunk) {
          const part = rows.slice(i, i + chunk);
          const values: unknown[] = [];
          const tuples = part.map((r) => {
            const ph = cols.map((c) => {
              values.push(r[c] ?? null);
              return `$${values.length}`;
            });
            return `(${ph.join(', ')})`;
          });
          await client.query(`INSERT INTO ${table} (${colList}) VALUES ${tuples.join(', ')}`, values);
        }
        console.log(`  ${table}: ${rows.length} rows copied`);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }

    // Verify: counts + checksums per table
    console.log('\nVerifying...');
    let ok = true;
    for (const table of TABLES) {
      const cols = sqliteColumns(table);
      const src = sqlite.prepare(`SELECT * FROM ${table}`).all() as Record<string, unknown>[];
      const dstRaw = (await client.query(`SELECT ${cols.map(pgIdent).join(', ')} FROM ${table}`)).rows as Record<
        string,
        unknown
      >[];
      const dst = dstRaw.map((r) => Object.fromEntries(cols.map((c) => [c, r[c.toLowerCase()]])));
      const a = checksum(src, cols);
      const b = checksum(dst, cols);
      const same = src.length === dst.length && a === b;
      ok &&= same;
      console.log(
        `  ${same ? 'OK  ' : 'DIFF'} ${table.padEnd(18)} sqlite=${String(src.length).padStart(5)} neon=${String(dst.length).padStart(5)}  checksum ${a} ${same ? '=' : '!='} ${b}`
      );
    }
    if (!ok) {
      console.error('\nVerification FAILED: see DIFF rows above.');
      process.exitCode = 1;
    } else {
      console.log('\nAll tables match.');
    }
  } finally {
    client.release();
    await pool.end();
    sqlite.close();
  }
}

main().catch((err) => {
  console.error('Migration failed, nothing was committed:', err);
  process.exit(1);
});
