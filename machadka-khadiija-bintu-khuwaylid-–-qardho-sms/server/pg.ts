/**
 * Postgres (Neon) access layer.
 *
 * Keeps the small `db.prepare(sql).get/all/run` surface the app was written
 * against (originally node:sqlite), but every call is now async. SQL written in
 * SQLite style is translated once per statement and cached:
 *   - `?` placeholders            -> `$1, $2, ...`
 *   - `datetime('now')`           -> UTC text timestamp ("YYYY-MM-DD HH24:MI:SS")
 *   - `INSERT OR IGNORE INTO ...` -> `INSERT INTO ... ON CONFLICT DO NOTHING`
 *   - `LIKE`                      -> `ILIKE` (SQLite LIKE is case-insensitive)
 *
 * Postgres folds unquoted identifiers to lower case, so tables are created with
 * lower-case columns and result rows are mapped back to the camelCase names the
 * app uses (see COLUMN_NAMES).
 *
 * Driver: node-postgres Pool on the pooled DATABASE_URL — the app is a
 * long-running Express server (Render), which is what Neon recommends `pg` for.
 */

import './env.ts';
import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';
import { AsyncLocalStorage } from 'node:async_hooks';

// COUNT(*) and other int8 values: return numbers, as SQLite did.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number.parseInt(v, 10));

function connectionString(name: 'DATABASE_URL' | 'DATABASE_URL_UNPOOLED'): string {
  const url = process.env[name] || (name === 'DATABASE_URL_UNPOOLED' ? process.env.DATABASE_URL : undefined);
  if (!url) {
    throw new Error(
      `[Machadka Qardho SMS] ${name} lama helin. Ku dar .env / .env.local (neon env pull) ama Render env vars.`
    );
  }
  // Neon URLs say sslmode=require; verify-full keeps the same checks and silences pg's warning.
  return url.replace('sslmode=require', 'sslmode=verify-full');
}

export const pool = new pg.Pool({
  connectionString: connectionString('DATABASE_URL'),
  max: Number(process.env.PG_POOL_MAX || 10),
  idleTimeoutMillis: 30_000,
});
// An idle connection dropping (e.g. compute scaled to zero) must not crash the server.
pool.on('error', (err) => console.error('[Machadka Qardho SMS] Postgres pool error:', err.message));
// On Vercel, let the platform close idle connections before it suspends an instance.
if (process.env.VERCEL) attachDatabasePool(pool);

/** Direct (non-pooled) client for schema changes, as Neon recommends for DDL. */
export async function withDirectClient<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: connectionString('DATABASE_URL_UNPOOLED') });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

// ---------------------------------------------------------------------------
// Column name mapping (lower-case Postgres keys -> camelCase app keys)
// ---------------------------------------------------------------------------
const COLUMN_NAMES = [
  // students
  'rollNumber', 'fullName', 'arabicName', 'birthDate', 'classId', 'admissionDate', 'photoUrl',
  'bloodGroup', 'guardianName', 'guardianPhone', 'guardianRelation', 'guardianAddress',
  'emergencyContact', 'portalUsername', 'idCardIssueDate', 'idCardExpiryDate', 'idCardStatus',
  'isDeleted', 'deletedAt', 'deletedBy', 'createdAt', 'updatedAt',
  // user_accounts
  'passwordHash', 'linkedTeacherId', 'linkedStaffId', 'linkedStudentId', 'linkedStudentIds',
  'tokenVersion', 'lastLoginAt', 'mustChangePassword', 'tempPasswordEnc',
  // audit_logs
  'studentId', 'ipAddress',
  // staff_attendance
  'staffId', 'personName', 'roleTitle', 'checkInTime', 'checkOutTime', 'recordedBy',
  // exam_card_batches / exam_cards
  'academicYear', 'examId', 'examTitle', 'className', 'examDate', 'cardsPerPage', 'studentCount',
  'cardCount', 'createdBy', 'createdByUsername', 'batchId', 'studentName', 'studentArabicName',
  'seatNumber',
  // schools (diiwaanka dugsiyada)
  'schemaName', 'schemaVersion', 'logoUrl',
];
const CAMEL_BY_LOWER = new Map(COLUMN_NAMES.map((c) => [c.toLowerCase(), c]));

function mapRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(row)) out[CAMEL_BY_LOWER.get(key) ?? key] = row[key];
  return out as T;
}

// ---------------------------------------------------------------------------
// SQLite -> Postgres SQL translation
// ---------------------------------------------------------------------------
export const NOW_TEXT_SQL = `to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')`;

/** Applies `fn` only to the parts of `sql` outside single-quoted string literals. */
function outsideStrings(sql: string, fn: (chunk: string) => string): string {
  return sql
    .split(/('(?:[^']|'')*')/g)
    .map((part, i) => (i % 2 === 1 ? part : fn(part)))
    .join('');
}

// ---------------------------------------------------------------------------
// Dugsiyo badan: dugsi kasta wuxuu leeyahay Postgres schema u gaar ah
// ---------------------------------------------------------------------------
/** Machadka asalka ah (Khadiija): xogtiisu waxay ku jirtaa schema-ha caadiga ah, SQL-kiisana waxba lagama beddelo. */
export const DEFAULT_SCHEMA = 'public';
export const SCHOOL_SCHEMA_RE = /^school_[a-z0-9]{6,20}$/;
const SCHOOL_TABLES = [
  'students', 'user_accounts', 'audit_logs', 'kv_store', 'staff_attendance', 'exam_card_batches', 'exam_cards',
];
const schoolContext = new AsyncLocalStorage<{ schema: string }>();

/** Wax kasta oo `fn` ka dhex dhaca (db, getKv, insertAuditLog ...) wuxuu taabtaa schema-ha dugsigan oo keliya. */
export function runInSchema<T>(schema: string, fn: () => T): T {
  if (schema !== DEFAULT_SCHEMA && !SCHOOL_SCHEMA_RE.test(schema)) throw new Error('Schema aan sax ahayn.');
  return schoolContext.run({ schema }, fn);
}

/** Qoraallada gacanta laga ordo (scripts/) oo keliya: wax walba machadka asalka ah ha ku shaqeeyaan. */
export function useDefaultSchoolForScript(): void {
  schoolContext.enterWith({ schema: DEFAULT_SCHEMA });
}

/**
 * Schema-ha codsigan. Haddii aan dugsi la cayimin waa la diidaa (fail closed): su'aal database oo aan
 * dugsigeeda la aqoon waligeed yaanay si aamusnaan ah ugu dhicin xogta dugsi kale.
 */
export function currentSchema(): string {
  const store = schoolContext.getStore();
  if (!store) throw new Error('Dugsiga codsigan lama cayimin (runInSchema ayaa maqan).');
  return store.schema;
}
export const inDefaultSchool = (): boolean => currentSchema() === DEFAULT_SCHEMA;

const TABLE_REF_RE = new RegExp(`\\b(FROM|JOIN|INTO|UPDATE)(\\s+)(${SCHOOL_TABLES.join('|')})\\b`, 'gi');
/** Shax aan schema lahayn oo ka hartay (tusaale shax cusub oo aan SCHOOL_TABLES lagu darin). */
const UNQUALIFIED_RE = /\b(?:FROM|JOIN|INTO|UPDATE)\s+(?!SET\b|SELECT\b)[a-z_]/i;

function qualifyTables(sql: string, schema: string): string {
  const out = outsideStrings(sql, (chunk) =>
    chunk.replace(TABLE_REF_RE, (_m, kw: string, ws: string, table: string) => `${kw}${ws}"${schema}".${table}`)
  );
  let leak = false;
  outsideStrings(out, (chunk) => {
    if (UNQUALIFIED_RE.test(chunk)) leak = true;
    return chunk;
  });
  if (leak) throw new Error('SQL shax aan dugsi u gaar ahayn taabanaysa lama oggola.');
  return out;
}

const translatedBySchema = new Map<string, Map<string, string>>();
function sqlForCurrentSchool(sql: string): string {
  const schema = currentSchema();
  const base = translateSql(sql);
  if (schema === DEFAULT_SCHEMA) return base;
  let cache = translatedBySchema.get(schema);
  if (!cache) translatedBySchema.set(schema, (cache = new Map()));
  let out = cache.get(base);
  if (out === undefined) cache.set(base, (out = qualifyTables(base, schema)));
  return out;
}

const translated = new Map<string, string>();
export function translateSql(sql: string): string {
  const cached = translated.get(sql);
  if (cached !== undefined) return cached;

  let out = sql.replace(/datetime\(\s*'now'\s*\)/gi, NOW_TEXT_SQL);
  let orIgnore = false;
  out = outsideStrings(out, (chunk) =>
    chunk
      .replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/gi, () => {
        orIgnore = true;
        return 'INSERT INTO';
      })
      .replace(/(?<!I)\bLIKE\b/gi, 'ILIKE')
  );
  if (orIgnore) out = out.replace(/;?\s*$/, ' ON CONFLICT DO NOTHING');

  let n = 0;
  out = outsideStrings(out, (chunk) => chunk.replace(/\?/g, () => `$${++n}`));

  translated.set(sql, out);
  return out;
}

// ---------------------------------------------------------------------------
// Query execution (transaction-aware)
// ---------------------------------------------------------------------------
const txClient = new AsyncLocalStorage<pg.PoolClient>();

type Param = string | number | boolean | null | undefined | bigint | Date;

async function query(sql: string, params: Param[]): Promise<pg.QueryResult> {
  const runner = txClient.getStore() ?? pool;
  const values = params.map((p) => (p === undefined ? null : p));
  return runner.query(sqlForCurrentSchool(sql), values);
}

export interface RunResult {
  changes: number;
}

export class Statement {
  private readonly sql: string;
  constructor(sql: string) {
    this.sql = sql;
  }

  async get<T = any>(...params: Param[]): Promise<T | undefined> {
    const res = await query(this.sql, params);
    return res.rows[0] ? mapRow<T>(res.rows[0]) : undefined;
  }

  async all<T = any>(...params: Param[]): Promise<T[]> {
    const res = await query(this.sql, params);
    return res.rows.map((r) => mapRow<T>(r));
  }

  async run(...params: Param[]): Promise<RunResult> {
    const res = await query(this.sql, params);
    return { changes: res.rowCount ?? 0 };
  }
}

export const db = {
  prepare(sql: string): Statement {
    return new Statement(sql);
  },

  /** Runs one or more statements without parameters. */
  async exec(sql: string): Promise<void> {
    const runner = txClient.getStore() ?? pool;
    await runner.query(sqlForCurrentSchool(sql));
  },

  /**
   * Runs `fn` in one transaction: every db call inside it (even in helpers it
   * awaits) uses the same connection. Nested calls join the outer transaction.
   */
  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    if (txClient.getStore()) return fn();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await txClient.run(client, fn);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  },
};

export type Db = typeof db;
