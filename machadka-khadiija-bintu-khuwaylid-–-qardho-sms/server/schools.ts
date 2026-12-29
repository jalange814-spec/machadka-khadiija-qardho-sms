/**
 * Diiwaanka dugsiyada (multi-school).
 *
 *  - Machadka asalka ah (id "default") xogtiisu waxay ku jirtaa schema-ha `public`, sidii ay ahayd.
 *  - Dugsi kasta oo cusub wuxuu helaa schema u gaar ah (`school_xxxxxxxx`) oo leh shaxdiisa: ardayda,
 *    akoonnada, natiijooyinka, lacagaha iyo audit log-ga. Shax ay dugsiyadu wadaagaan ma jirto.
 *  - Shaxda `public.schools` waxay haysaa oo keliya magaca, koodhka iyo xaaladda dugsiga.
 *
 * Login-ku koodhka dugsiga ayuu ku garanayaa dugsiga; token-ku wuxuu wataa id-ga dugsiga, codsi kastana
 * wuxuu ku dhex shaqeeyaa schema-ha dugsigaas (runInSchema).
 */

import crypto from 'node:crypto';
import { db, withDirectClient, runInSchema, DEFAULT_SCHEMA, SCHOOL_SCHEMA_RE } from './pg.ts';
import { SCHEMA_SQL, DEFAULT_RBAC_POLICIES, setKv, getKv, insertAuditLog } from './db.ts';
import { hashPassword, sealTempPassword, generateTempPassword } from './auth.ts';
import type { Examination, SchoolSettings } from '../src/types.ts';

export const DEFAULT_SCHOOL_ID = 'default';
const SCHEMA_VERSION = crypto.createHash('sha256').update(SCHEMA_SQL).digest('hex').slice(0, 16);

export interface School {
  id: string;
  code: string;
  schemaName: string;
  name: string;
  status: 'Active' | 'Suspended';
  createdAt?: string;
  createdBy?: string;
  schemaVersion?: string;
}

const REGISTRY_SQL = `
  CREATE TABLE IF NOT EXISTS public.schools (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    schemaName TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Active',
    schemaVersion TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    createdBy TEXT NOT NULL DEFAULT ''
  );
`;

export const defaultSchoolCode = (): string => String(process.env.SCHOOL_CODE || '8144').trim();
const defaultSchool = (): School => ({
  id: DEFAULT_SCHOOL_ID,
  code: defaultSchoolCode(),
  schemaName: DEFAULT_SCHEMA,
  name: '',
  status: 'Active',
});

// Diiwaanka waxaa la akhriyaa codsi kasta; 20 ilbiriqsi ayaa la xasuustaa (hakintu isla markiiba uma dhacdo instance kale).
const CACHE_MS = 20_000;
let cache: { at: number; list: School[] } | null = null;
const forget = () => {
  cache = null;
};

/** Dugsiyada la diiwaangeliyay (machadka asalka ah kuma jiro). */
async function listRegistered(fresh = false): Promise<School[]> {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.list;
  const list = await runInSchema(DEFAULT_SCHEMA, () => db.prepare('SELECT * FROM schools ORDER BY createdAt ASC').all<School>());
  cache = { at: Date.now(), list };
  return list;
}

export async function findSchoolByCode(code: string): Promise<School | undefined> {
  if (!code) return undefined;
  if (code === defaultSchoolCode()) return defaultSchool();
  const hit = (await listRegistered()).find((s) => s.code === code);
  return hit ?? (await listRegistered(true)).find((s) => s.code === code);
}

/** `undefined` = token hore oo aan dugsi lahayn → machadka asalka ah. */
export async function findSchoolById(id: string | undefined): Promise<School | undefined> {
  if (id === undefined || id === DEFAULT_SCHOOL_ID) return defaultSchool();
  const hit = (await listRegistered()).find((s) => s.id === id);
  return hit ?? (await listRegistered(true)).find((s) => s.id === id);
}

/** Bilowga server-ka: diiwaanka samee, dugsiyada jirana u cusboonaysii qaab-dhismeedka shaxdooda. */
export async function initSchools(): Promise<void> {
  // Inta badan waxba lama beddelo: hal su'aal oo fudud ayaa ku filan (cold start dhakhso ah).
  const upToDate = await runInSchema(DEFAULT_SCHEMA, async () => {
    const exists = await db.prepare("SELECT to_regclass('public.schools') IS NOT NULL AS ok").get<{ ok: boolean }>();
    if (!exists?.ok) return false;
    const old = await db.prepare('SELECT COUNT(*) AS n FROM schools WHERE schemaVersion <> ?').get<{ n: number }>(SCHEMA_VERSION);
    return Number(old?.n || 0) === 0;
  });
  if (upToDate) return;
  await withDirectClient(async (client) => {
    await client.query('SELECT pg_advisory_lock(728144)'); // laba instance oo isku mar bilaabmay
    await client.query(REGISTRY_SQL);
    const res = await client.query('SELECT schemaname FROM public.schools WHERE schemaversion <> $1', [SCHEMA_VERSION]);
    for (const row of res.rows as { schemaname: string }[]) {
      if (!SCHOOL_SCHEMA_RE.test(row.schemaname)) continue;
      await client.query('BEGIN');
      try {
        await client.query(`SET LOCAL search_path TO "${row.schemaname}"`);
        await client.query(SCHEMA_SQL);
        await client.query('UPDATE public.schools SET schemaversion = $1 WHERE schemaname = $2', [SCHEMA_VERSION, row.schemaname]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      }
    }
  });
  forget();
}

export interface NewSchoolInput {
  name: string;
  arabicName?: string;
  location?: string;
  phone?: string;
  academicYear?: string;
  logoUrl?: string;
  code?: string;
  adminName: string;
  adminUsername: string;
}

export class SchoolError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const CODE_RE = /^\d{4,8}$/;
async function assertCodeFree(code: string, exceptId?: string): Promise<void> {
  if (!CODE_RE.test(code)) throw new SchoolError(400, 'Koodhku waa inuu ahaadaa 4 ilaa 8 tiro.');
  const taken = code === defaultSchoolCode() || (await listRegistered(true)).some((s) => s.code === code && s.id !== exceptId);
  if (taken) throw new SchoolError(409, 'Koodhkan dugsi kale ayaa isticmaala. Dooro mid kale.');
}
async function freeCode(): Promise<string> {
  const used = new Set([defaultSchoolCode(), ...(await listRegistered(true)).map((s) => s.code)]);
  for (;;) {
    const code = String(crypto.randomInt(1000, 10000));
    if (!used.has(code)) return code;
  }
}

/** Dugsi cusub: schema + shaxo, dejinta, xeerarka doorarka iyo akoonka Super Admin-ka dugsiga. */
export async function createSchool(
  input: NewSchoolInput,
  createdBy: string
): Promise<{ school: School; admin: { username: string; tempPassword: string } }> {
  const name = input.name.trim();
  const adminUsername = input.adminUsername.trim().toLowerCase();
  const adminName = input.adminName.trim();
  if (name.length < 3 || name.length > 120) throw new SchoolError(400, 'Qor magaca dugsiga (3 ilaa 120 xaraf).');
  if (!adminName) throw new SchoolError(400, 'Qor magaca maamulaha dugsiga.');
  if (!/^[a-z0-9._-]{3,40}$/.test(adminUsername)) {
    throw new SchoolError(400, 'Username-ka maamulaha: 3 ilaa 40 xaraf (a-z, 0-9, . _ -), meel bannaan ma leh.');
  }
  const code = input.code?.trim() || (await freeCode());
  await assertCodeFree(code);

  const id = `s${crypto.randomBytes(5).toString('hex')}`;
  const schemaName = `school_${id}`;
  const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
  const tempPassword = generateTempPassword();
  const year = input.academicYear?.trim() || String(new Date().getFullYear());

  await withDirectClient(async (client) => {
    await client.query('BEGIN');
    try {
      await client.query(`CREATE SCHEMA "${schemaName}"`);
      await client.query(`SET LOCAL search_path TO "${schemaName}"`);
      await client.query(SCHEMA_SQL);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    }
  });

  try {
    await runInSchema(schemaName, () =>
      db.transaction(async () => {
        const settings: SchoolSettings = {
          institutionName: name,
          arabicName: input.arabicName?.trim() || '',
          location: input.location?.trim() || '',
          academicYear: year,
          principalName: adminName,
          phone: input.phone?.trim() || '',
          email: '',
          currency: 'USD',
          currencySymbol: '$',
          logoUrl: input.logoUrl || '/icons/maamulka-512.png',
          primaryColor: '#005A51',
          goldColor: '#FCA700',
        };
        const exam = (n: 1 | 2, title: string, maxMarks: number): Examination => ({
          id: `EXAM-0${n}`,
          title,
          term: title,
          academicYear: year,
          startDate: now.slice(0, 10),
          endDate: now.slice(0, 10),
          status: 'Draft',
          maxMarks,
        });
        await setKv('settings', settings);
        await setKv('rbacPolicies', DEFAULT_RBAC_POLICIES);
        await setKv('exams', [exam(1, 'Imtixaanka Bille', 20), exam(2, 'Imtixaanka Kal-ka Dambe', 80)]);
        await setKv('seed_disabled', true);
        await db
          .prepare(
            `INSERT INTO user_accounts (id, username, email, passwordHash, tempPasswordEnc, fullName, role, mustChangePassword, tokenVersion, status)
             VALUES (?, ?, ?, ?, ?, ?, 'Super Admin', 1, 1, 'Active')`
          )
          .run('USR-ADMIN-01', adminUsername, `${adminUsername}@dugsi.maamulka.com`, hashPassword(tempPassword), sealTempPassword(tempPassword), adminName);
        await insertAuditLog({
          username: adminUsername,
          user: adminName,
          role: 'Super Admin',
          action: 'CREATE',
          module: 'Dugsiga',
          resource: `school:${id}`,
          status: 'Success',
          details: `Dugsiga "${name}" waa la abuuray.`,
          ipAddress: '',
        });
      })
    );
    await runInSchema(DEFAULT_SCHEMA, () =>
      db
        .prepare('INSERT INTO schools (id, code, schemaName, name, status, schemaVersion, createdAt, createdBy) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, code, schemaName, name, 'Active', SCHEMA_VERSION, now, createdBy)
    );
  } catch (err) {
    // Schema-han codsigan ayaa hadda abuuray oo weli lama diiwaangelin: nadiifi.
    await withDirectClient((client) => client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`)).catch(() => {});
    throw err;
  } finally {
    forget();
  }
  return {
    school: { id, code, schemaName, name, status: 'Active', createdAt: now, createdBy, schemaVersion: SCHEMA_VERSION },
    admin: { username: adminUsername, tempPassword },
  };
}

async function mustFind(id: string): Promise<School> {
  const school = (await listRegistered(true)).find((s) => s.id === id);
  if (!school) throw new SchoolError(404, 'Dugsigan lama helin.');
  return school;
}

export async function updateSchool(id: string, patch: { name?: string; code?: string; status?: string }): Promise<School> {
  const school = await mustFind(id);
  const next: School = { ...school };
  if (typeof patch.name === 'string') {
    next.name = patch.name.trim();
    if (next.name.length < 3 || next.name.length > 120) throw new SchoolError(400, 'Qor magaca dugsiga (3 ilaa 120 xaraf).');
  }
  if (typeof patch.code === 'string' && patch.code.trim() !== school.code) {
    next.code = patch.code.trim();
    await assertCodeFree(next.code, id);
  }
  if (patch.status === 'Active' || patch.status === 'Suspended') next.status = patch.status;
  await runInSchema(DEFAULT_SCHEMA, () =>
    db.prepare('UPDATE schools SET name = ?, code = ?, status = ? WHERE id = ?').run(next.name, next.code, next.status, id)
  );
  if (next.name !== school.name) {
    await runInSchema(school.schemaName, async () => {
      await setKv('settings', { ...(await getKv<Partial<SchoolSettings>>('settings', {})), institutionName: next.name });
    });
  }
  forget();
  return next;
}

/** Password cusub oo ku-meel-gaar ah Super Admin-kii dugsiga loo abuuray (haddii uu lumiyo). */
export async function resetSchoolAdmin(id: string): Promise<{ username: string; tempPassword: string }> {
  const school = await mustFind(id);
  return runInSchema(school.schemaName, async () => {
    const admin = await db
      .prepare("SELECT id, username FROM user_accounts WHERE role = 'Super Admin' AND status <> 'Deleted' ORDER BY createdAt ASC, id ASC LIMIT 1")
      .get<{ id: string; username: string }>();
    if (!admin) throw new SchoolError(404, 'Dugsigan Super Admin ma laha.');
    const tempPassword = generateTempPassword();
    await db
      .prepare(
        "UPDATE user_accounts SET passwordHash = ?, tempPasswordEnc = ?, mustChangePassword = 1, status = 'Active', tokenVersion = tokenVersion + 1 WHERE id = ?"
      )
      .run(hashPassword(tempPassword), sealTempPassword(tempPassword), admin.id);
    return { username: admin.username, tempPassword };
  });
}

export interface SchoolSummary {
  id: string;
  code: string;
  name: string;
  status: School['status'];
  createdAt: string;
  isDefault: boolean;
  students: number;
  teachers: number;
  users: number;
  adminUsername: string;
  logoUrl: string;
}

/** Tirooyin oo keliya: magacyada ardayda ama natiijooyinka dugsi kale halkan kama soo baxaan. */
export async function listSchoolSummaries(): Promise<SchoolSummary[]> {
  const all = [defaultSchool(), ...(await listRegistered(true))];
  return Promise.all(
    all.map((s) =>
      runInSchema(s.schemaName, async () => {
        const count = async (sql: string) => Number((await db.prepare(sql).get<{ n: number }>())?.n || 0);
        const [settings, students, teachers, users, admin] = await Promise.all([
          getKv<Partial<SchoolSettings>>('settings', {}),
          count("SELECT COUNT(*) AS n FROM students WHERE isDeleted = 0 AND status = 'Active'"),
          count("SELECT COUNT(*) AS n FROM user_accounts WHERE role = 'Teacher' AND status = 'Active'"),
          count("SELECT COUNT(*) AS n FROM user_accounts WHERE status <> 'Deleted'"),
          db
            .prepare("SELECT username FROM user_accounts WHERE role = 'Super Admin' AND status <> 'Deleted' ORDER BY createdAt ASC, id ASC LIMIT 1")
            .get<{ username: string }>(),
        ]);
        const isDefault = s.id === DEFAULT_SCHOOL_ID;
        return {
          id: s.id,
          code: s.code,
          name: settings.institutionName || s.name,
          status: s.status,
          createdAt: s.createdAt || '',
          isDefault,
          students,
          teachers,
          users,
          adminUsername: isDefault ? '' : admin?.username || '',
          logoUrl: settings.logoUrl || '',
        };
      })
    )
  );
}
