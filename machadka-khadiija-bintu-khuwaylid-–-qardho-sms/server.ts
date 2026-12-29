/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import dotenv from 'dotenv';
// Neon writes its variables to .env.local (neon deploy / neon env pull); .env may hold the rest.
dotenv.config({ path: ['.env.local', '.env'], quiet: true });
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  db,
  initDatabase,
  getKv,
  setKv,
  insertAuditLog,
  sanitizeUser,
  sanitizeStudent,
  createStudentWithAccount,
  resetAllToSeed,
  DEFAULT_RBAC_POLICIES,
  syncTeacherUserAccounts,
  accountEmailDomain,
} from './server/db.ts';
import { runInSchema, inDefaultSchool, DEFAULT_SCHEMA } from './server/pg.ts';
import {
  DEFAULT_SCHOOL_ID,
  SchoolError,
  createSchool,
  findSchoolByCode,
  findSchoolById,
  initSchools,
  listSchoolSummaries,
  resetSchoolAdmin,
  updateSchool,
} from './server/schools.ts';
import type { School } from './server/schools.ts';
import type { DbStudentRow, DbUserRow } from './server/db.ts';
import { externalizeImages, readStoredImage, storageEnabled, FILES_ROUTE_PREFIX } from './server/storage.ts';
import { realtimeEnabled, realtimeUrl, sealTicketsVersion } from './server/realtime.ts';
import {
  hashPassword,
  verifyPassword,
  isBcryptHash,
  signAuthToken,
  verifyAuthToken,
  revokeAuthToken,
  sealTempPassword,
  openTempPassword,
  generateTempPassword,
  generatePin,
} from './server/auth.ts';
import {
  calculateStudentExperience,
  calculateSixYearExpiry,
  generateMachadStudentUsername,
} from './src/utils/experience.ts';
import { classResult } from './src/utils/classAverage.ts';
import { getSubjectsForClass } from './src/utils/classSubjects.ts';
import { makeSittingClass } from './src/utils/resultClass.ts';
import type {
  UserRole,
  UserAccount,
  AuditLog,
  Examination,
  ExamMark,
  AttendanceRecord,
  StudentInvoice,
  FeePayment,
  IncomeRecord,
  ExpenseVoucher,
  StaffMember,
  StaffLeaveRequest,
  StaffAttendanceRecord,
  PayrollRecord,
  TimetableSlot,
  Announcement,
  SupportTicket,
  SchoolClass,
  Subject,
  Teacher,
  SchoolSettings,
  FeeStructure,
  ExamCardBatch,
  ExamCard,
  SearchCategory,
  GlobalSearchStudentHit,
  RbacPermissionPolicy,
} from './src/types.ts';

interface AuthenticatedRequest extends Request {
  authUser?: UserAccount;
  authToken?: string;
  /** Dugsiga uu token-ku ka tirsan yahay */
  school?: School;
}

const ALL_USER_ROLES: UserRole[] = [
  'Super Admin',
  'Administrator',
  'Academic Manager',
  'Accountant',
  'HR Manager',
  'Receptionist',
  'Teacher',
  'Institute',
  'Student',
  'Parent',
];
const ADMIN_ROLES: UserRole[] = ['Super Admin', 'Administrator', 'Academic Manager'];
const ACCOUNT_ADMIN_ROLES: UserRole[] = ['Super Admin', 'Administrator'];
const STAFF_ATTENDANCE_ROLES: UserRole[] = ['Super Admin', 'Administrator', 'Academic Manager', 'HR Manager'];
const EXAM_CARD_ROLES: UserRole[] = ['Super Admin', 'Administrator', 'Academic Manager'];

// Macallinku wuxuu arkaa oo wax ka bedeli karaa maadooyinka uu dhigo oo keliya:
// maadada loogu qoray (subject.teacherId) iyo maadooyinka jadwalka xiisadaha loogu qoray.
// Fasalladiisu waa fasallada maadooyinkaas. Haddii maamulku u furay fasallo gaar ah
// (classAccess), kuwaas ayaa lagu xaddidaa. Fasallada la joojiyay (isActive === false) lama tuso.
async function getTeacherAssignedScope(teacherId: string | undefined, userId?: string) {
  const classes = (await getKv<SchoolClass[]>('classes', [])).filter((c) => c.isActive !== false);
  const activeIds = new Set(classes.map((c) => c.id));
  const subjects = await getKv<Subject[]>('subjects', []);
  const timetable = await getKv<TimetableSlot[]>('timetable', []);
  const access = userId ? (await getKv<Record<string, string[]>>('classAccess', {}))[userId] : undefined;
  const allow = Array.isArray(access) && access.length > 0 ? new Set(access) : null;

  const mine = new Set<string>();
  if (teacherId) {
    subjects.forEach((s) => { if (s.teacherId === teacherId) mine.add(s.id); });
    timetable.forEach((t) => { if (t.teacherId === teacherId && t.subjectId) mine.add(t.subjectId); });
  }
  let subjectIds: Set<string>;
  if (mine.size > 0) {
    subjectIds = new Set(
      subjects
        .filter((s) => mine.has(s.id) && (!s.classId || (activeIds.has(s.classId) && (!allow || allow.has(s.classId)))))
        .map((s) => s.id)
    );
  } else if (allow) {
    subjectIds = new Set(subjects.filter((s) => s.classId && allow.has(s.classId) && activeIds.has(s.classId)).map((s) => s.id));
  } else {
    subjectIds = new Set();
  }
  const classIds = new Set(
    subjects.filter((s) => subjectIds.has(s.id) && s.classId).map((s) => s.classId as string)
  );
  if (allow && mine.size === 0) classes.forEach((c) => { if (allow.has(c.id)) classIds.add(c.id); });
  const slotIds = new Set(
    timetable.filter((t) => teacherId && t.teacherId === teacherId && subjectIds.has(t.subjectId)).map((t) => t.id)
  );
  return { classIds, subjectIds, slotIds };
}

/** Teachers may only take attendance and enter results; this blocks them from anything else. */
function blockTeachers(moduleName: string) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (req.authUser?.role === 'Teacher') {
      await recordUnauthorizedAccess(
        req,
        moduleName,
        req.originalUrl,
        `Macallinka ${req.authUser.username} wuxuu isku dayay ${req.method} ${req.originalUrl}.`
      );
      res.status(403).json({ error: 'Forbidden: Macallinku wuxuu geli karaa xaadiriska iyo natiijada oo kaliya.' });
      return;
    }
    next();
  };
}

/** Students and parents only see the student portal; this blocks them from the help desk. */
function blockStudents(moduleName: string) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (req.authUser?.role === 'Student' || req.authUser?.role === 'Parent') {
      await recordUnauthorizedAccess(
        req,
        moduleName,
        req.originalUrl,
        `Akoonka ${req.authUser.username} wuxuu isku dayay ${req.method} ${req.originalUrl}.`
      );
      res.status(403).json({ error: 'Forbidden: Bogga ardayga oo kaliya ayaa laguu oggol yahay.' });
      return;
    }
    next();
  };
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

async function recordUnauthorizedAccess(
  req: AuthenticatedRequest,
  moduleName: string,
  resource: string,
  details: string
): Promise<void> {
  const user = req.authUser;
  await insertAuditLog({
    studentId: user?.linkedStudentId,
    username: user?.username || 'anonymous',
    user: user ? `${user.fullName} (${user.username})` : 'Unauthenticated',
    role: user?.role || 'Student',
    action: 'UNAUTHORIZED_ACCESS',
    module: moduleName,
    resource,
    status: 'Failure',
    details,
    ipAddress: getClientIp(req),
  });
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required (Token ma maqna).' });
    return;
  }

  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session-kaagu wuu dhacay ama ma saxna.' });
    return;
  }

  // Token-ku (saxiixan) wuxuu sheegayaa dugsiga; wax kasta oo ka dambeeya waxay ku dhex shaqeeyaan xogtiisa oo keliya.
  const school = await findSchoolById(payload.school);
  if (!school) {
    res.status(401).json({ error: 'Dugsiga akoonkan lama helin. Fadlan dib u soo gal.' });
    return;
  }
  if (school.status !== 'Active') {
    res.status(403).json({ error: 'Adeegga dugsigan waa la hakiyay. La xiriir Maamulka.' });
    return;
  }
  req.school = school;
  await runInSchema(school.schemaName, () => authenticateInSchool(req, res, next, payload, token));
}

async function authenticateInSchool(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
  payload: NonNullable<ReturnType<typeof verifyAuthToken>>,
  token: string
): Promise<void> {
  const userRow = await db
    .prepare('SELECT * FROM user_accounts WHERE id = ?')
    .get(payload.userId) as unknown as DbUserRow | undefined;

  if (!userRow) {
    res.status(401).json({ error: 'Akoonka lama helin.' });
    return;
  }

  const rowTokenVersion = typeof userRow.tokenVersion === 'number' ? userRow.tokenVersion : 1;
  const payloadTokenVersion = typeof payload.tokenVersion === 'number' ? payload.tokenVersion : 1;
  if (payloadTokenVersion !== rowTokenVersion) {
    res.status(401).json({ error: 'Session-kaaga waa la joojiyay ama waa la cusboonaysiiyay. Fadlan dib u soo gal.' });
    return;
  }

  if (
    userRow.status === 'Deactivated' ||
    userRow.status === 'Suspended' ||
    userRow.status === 'Withdrawn' ||
    userRow.status === 'Deleted'
  ) {
    res.status(403).json({ error: `Akoonkan waa ${userRow.status}. Ma geli karo nidaamka.` });
    return;
  }

  if (userRow.role === 'Student' && userRow.linkedStudentId) {
    const stuRow = await db
      .prepare('SELECT * FROM students WHERE id = ?')
      .get(userRow.linkedStudentId) as unknown as DbStudentRow | undefined;

    if (!stuRow || stuRow.isDeleted === 1 || stuRow.status === 'Deleted') {
      res.status(403).json({ error: 'Diiwaanka ardaygan waa la tirtiray. Ma geli karo nidaamka.' });
      return;
    }
    if (stuRow.status === 'Withdrawn' || stuRow.status === 'Dropped' || stuRow.status === 'Suspended') {
      res.status(403).json({
        error: `Ardaygan xaaladdiisu waa ${stuRow.status}. Portal-ka firfircoon looma oggola.`,
      });
      return;
    }
  }

  req.authUser = withPlatformFlag(sanitizeUser(userRow), req.school);
  req.authToken = token;

  // Akoon "eegis kaliya" (read_only): wax walba wuu arki karaa, laakiin isbeddel ma samayn karo.
  if (
    Array.isArray(req.authUser.permissions) &&
    req.authUser.permissions.includes('read_only') &&
    !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
    !/^\/api\/(auth\/logout|realtime\/tickets)\/?$/.test(req.originalUrl.split('?')[0])
  ) {
    res.status(403).json({ error: 'Akoonkan waa eegis kaliya (read-only). Isbeddel lama samayn karo.' });
    return;
  }
  next();
}

/** Dugsiga lagu qoro token cusub (machadka asalka ah: maqan, sidii hore). */
const schoolClaim = (req: AuthenticatedRequest): string | undefined =>
  req.school && req.school.id !== DEFAULT_SCHOOL_ID ? req.school.id : undefined;

/**
 * Maamulaha platform-ka (abuuraha dugsiyada): Super Admin-ka machadka asalka ah oo keliya, akoon "eegis kaliya" ahna maya.
 * Super Admin-ka dugsi kale waligiis ma noqdo.
 */
function isPlatformAdmin(user: UserAccount | undefined, school: School | undefined): boolean {
  return Boolean(
    user && school?.id === DEFAULT_SCHOOL_ID && user.role === 'Super Admin' && !(user.permissions || []).includes('read_only')
  );
}

/** Calaamad menu-ga keliya (client); server-ku had iyo jeer isPlatformAdmin ayuu ku hubiyaa. */
function withPlatformFlag(user: UserAccount, school: School | undefined): UserAccount {
  return isPlatformAdmin(user, school) ? { ...user, permissions: [...(user.permissions || []), 'platform:schools'] } : user;
}

async function requirePlatformAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  if (isPlatformAdmin(req.authUser, req.school)) {
    next();
    return;
  }
  await recordUnauthorizedAccess(req, 'Dugsiyada', req.originalUrl, `Isku day maamulka dugsiyada: ${req.authUser?.username}.`);
  res.status(403).json({ error: 'Forbidden: Maamulaha platform-ka oo keliya.' });
}

function requireRoles(allowedRoles: UserRole[], moduleName: string) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(user.role)) {
      await recordUnauthorizedAccess(
        req,
        moduleName,
        req.originalUrl,
        `Isku day aan la oggolayn (${req.method} ${req.originalUrl}) oo uu sameeyay ${user.username} (${user.role}).`
      );
      res.status(403).json({
        error: 'Forbidden: Doorkaagu ma laha oggolaansho uu ku sameeyo hawshan.',
      });
      return;
    }
    next();
  };
}

/** Rukhsad gaar ah oo Super Admin-ku siiyay qofka (tusaale 'students:edit'). */
function hasGrant(user: UserAccount | undefined, permission: string): boolean {
  return Boolean(user && Array.isArray(user.permissions) && user.permissions.includes(permission));
}

/** Doorarka ama qofka leh rukhsadda gaarka ah (tusaale 'students:create'). */
function requireRolesOrPermission(allowedRoles: UserRole[], permission: string, moduleName: string) {
  const byRole = requireRoles(allowedRoles, moduleName);
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const user = req.authUser;
    if (user && Array.isArray(user.permissions) && user.permissions.includes(permission)) {
      next();
      return;
    }
    await byRole(req, res, next);
  };
}

async function assertStudentOrAdminOwnership(
  req: AuthenticatedRequest,
  res: Response,
  targetStudentId: string,
  moduleName: string
): Promise<boolean> {
  const user = req.authUser;
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return false;
  }
  if (user.role === 'Student') {
    if (user.linkedStudentId !== targetStudentId) {
      await recordUnauthorizedAccess(
        req,
        moduleName,
        `student:${targetStudentId}`,
        `Ardayga ${user.username} (${user.linkedStudentId}) ayaa isku dayay inuu galo xogta arday kale (${targetStudentId}).`
      );
      res.status(403).json({
        error: 'Forbidden: Ardaygu wuxuu eegi karaa xogtiisa gaarka ah oo kaliya.',
      });
      return false;
    }
    return true;
  }
  if (user.role === 'Parent') {
    const allowedIds = user.linkedStudentIds || (user.linkedStudentId ? [user.linkedStudentId] : []);
    if (!allowedIds.includes(targetStudentId)) {
      await recordUnauthorizedAccess(
        req,
        moduleName,
        `student:${targetStudentId}`,
        `Waalidka ${user.username} ayaa isku dayay inuu galo xogta arday uusan masuul ka ahayn (${targetStudentId}).`
      );
      res.status(403).json({
        error: 'Forbidden: Waalidku wuxuu eegi karaa ubadkiisa diiwaangashan oo kaliya.',
      });
      return false;
    }
    return true;
  }
  return true;
}

const app = express();
export default app; // Vercel runs the exported app as one function (see scripts/build-vercel.mjs)

// Schema setup and one-time fixes run once per server instance, before the first request.
let databaseReady: Promise<void> | null = null;
function ensureDatabase(): Promise<void> {
  if (!databaseReady) {
    databaseReady = initDatabase().then(initSchools).catch((err) => {
      databaseReady = null; // let the next request try again
      throw err;
    });
  }
  return databaseReady;
}
app.use((_req, _res, next) => {
  ensureDatabase().then(() => next(), next);
});

app.use(express.json({ limit: '6mb' }));

// Express 4 ignores promises returned by handlers, so a failed database call in an
// async handler would leave the request hanging. Forward those errors to next().
for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
  const register = (app[method] as (...args: unknown[]) => unknown).bind(app);
  (app as unknown as Record<string, unknown>)[method] = (...args: unknown[]) => {
    if (method === 'get' && args.length === 1) return register(...args); // app.get('setting')
    const [route, ...handlers] = args;
    return register(
      route,
      ...handlers.map((h) =>
        typeof h === 'function' && h.length < 4
          ? (req: Request, res: Response, next: NextFunction) => {
              Promise.resolve((h as (...a: unknown[]) => unknown)(req, res, next)).catch(next);
            }
          : h
      )
    );
  };
}

// Writes run one at a time, as they did with the synchronous SQLite driver. Most
// collections are JSON documents updated read-modify-write; without this, two
// concurrent saves could overwrite each other's changes.
let writeQueueTail: Promise<void> = Promise.resolve();
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  if (req.path === '/realtime/tickets') return next(); // read-only: sealing touches no data
  let release!: () => void;
  const previous = writeQueueTail;
  writeQueueTail = new Promise<void>((resolve) => (release = resolve));
  void previous.then(() => {
    let released = false;
    const free = () => {
      if (!released) {
        released = true;
        release();
      }
    };
    res.once('finish', free);
    res.once('close', free);
    next();
  });
});

// ============================================================
// HEALTH CHECK
// ============================================================
app.get('/api/health', async (_req, res) => {
  res.json({ ok: true, service: 'machadka-qardho-sms' });
});

// ============================================================
// STORED IMAGES (Neon Object Storage, bucket "uploads")
// Public like the old inline photos were: <img> tags send no auth header.
// Keys are SHA-256 content hashes, so they can't be guessed or enumerated.
// ============================================================
app.get('/api/files/*', async (req: Request, res: Response) => {
  const key = String((req.params as Record<string, string>)[0] || '');
  const file = storageEnabled ? await readStoredImage(key) : null;
  if (!file) {
    res.status(404).json({ error: 'Faylka lama helin.' });
    return;
  }
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(file.body);
});

// ============================================================
// AUTHENTICATION ENDPOINTS
// ============================================================
// ============================================================
// PASSWORD POLICY & LOGIN LOCKOUT
// ============================================================
const WEAK_PASSWORDS = new Set([
  'admin', 'admin123', 'password', 'password1', '12345678', '123456789', '1234567890',
  'qwerty123', 'machad@123', 'machad123', 'teacher@2026', 'parent@2026', 'admin@2026', '11111111', '00000000',
]);

/** Returns an error message if the password is weak, otherwise null. */
function passwordPolicyError(password: string, username?: string): string | null {
  const pw = password || '';
  if (pw.length < 8) return 'Furaha sirta ah waa inuu ahaadaa ugu yaraan 8 xaraf.';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Furaha sirta ah waa inuu leeyahay xarfo IYO tirooyin (tusaale: Buug2027).';
  if (WEAK_PASSWORDS.has(pw.toLowerCase())) return 'Furahan aad buu u fudud yahay, fadlan dooro mid kale.';
  if (username && username.length >= 3 && pw.toLowerCase().includes(username.toLowerCase())) {
    return 'Furaha sirta ah yaanu ku jirin username-kaaga.';
  }
  if (/^(.)\1+$/.test(pw)) return 'Furaha sirta ah yaanu ahaan hal xaraf oo soo noqnoqda.';
  return null;
}

const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;
const loginAttempts = new Map<string, { count: number; lockedUntil: number }>();
function loginKey(id: string, ip: string) {
  return `${id}|${ip}`;
}
function registerLoginFailure(key: string) {
  const now = Date.now();
  const cur = loginAttempts.get(key);
  // Haddii xannibaaddii hore dhammaatay, tirinta dib u bilow
  const count = cur && cur.lockedUntil > 0 && cur.lockedUntil <= now ? 1 : (cur?.count || 0) + 1;
  loginAttempts.set(key, { count, lockedUntil: count >= LOGIN_MAX_ATTEMPTS ? now + LOGIN_LOCK_MS : 0 });
  return LOGIN_MAX_ATTEMPTS - count;
}

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const rawCode = req.body?.schoolCode;
  const code = typeof rawCode === 'string' ? rawCode.trim() : String(rawCode ?? '').trim();
  const school = await findSchoolByCode(code);
  // Koodh khaldan: dugsi lama garanayo, sidaas darteed waxba dugsi gaar ah looma qoro (schema default, eeg hoos).
  await runInSchema(school?.schemaName ?? DEFAULT_SCHEMA, () => handleLogin(req, res, code, school));
});

async function handleLogin(req: Request, res: Response, cleanSchoolCode: string, school: School | undefined): Promise<void> {
  const { identifier, password, expectedRole } = req.body || {};
  const cleanId = typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';
  const cleanPass = typeof password === 'string' ? password.trim() : '';
  const ipAddress = getClientIp(req);

  if (!cleanId || !cleanPass) {
    res.status(400).json({
      success: false,
      message: 'Fadlan geli Aqoonsigaaga (Username / Email / ID) iyo Furaha Sirta ah (Password).',
    });
    return;
  }

  // Lockout: 5 isku day oo khaldan -> 15 daqiiqo xannibaad
  const attemptKey = loginKey(cleanId, `${ipAddress}|${school?.id || 'x'}`);
  const attempt = loginAttempts.get(attemptKey);
  if (attempt && attempt.lockedUntil > Date.now()) {
    const mins = Math.ceil((attempt.lockedUntil - Date.now()) / 60000);
    res.status(429).json({
      success: false,
      message: `Isku day badan oo khaldan. Akoonkan waa la xannibay ${mins} daqiiqo. Fadlan sug.`,
    });
    return;
  }

  // School Code: wuxuu go'aamiyaa dugsiga uu qofku gelayo
  if (!school) {
    const known = await db.prepare('SELECT 1 FROM user_accounts WHERE lower(username) = ?').get(cleanId);
    if (known) {
      await insertAuditLog({
        username: cleanId,
        user: cleanId,
        role: (expectedRole as UserRole) || 'Student',
        action: 'LOGIN_FAILED',
        module: 'Authentication',
        resource: 'auth/login',
        status: 'Failure',
        details: `Isku day gelitaan fashilmay: School Code khaldan (${cleanId}).`,
        ipAddress,
      });
    }
    res.status(401).json({
      success: false,
      message: cleanSchoolCode ? 'School Code-ka ma saxna.' : 'Fadlan geli School Code-ka.',
    });
    return;
  }
  if (school.status !== 'Active') {
    res.status(403).json({ success: false, message: 'Adeegga dugsigan waa la hakiyay. La xiriir Maamulka.' });
    return;
  }

  // 1. Lookup direct user_accounts by username, email, or id
  // ("machad_stu_2026_093" ama "machad stu 2026 093" -> "machad-stu-2026-093")
  const dashedId = cleanId.replace(/[_\s]+/g, '-');
  let userRow = await db
    .prepare(
      `SELECT * FROM user_accounts
       WHERE lower(username) = ? OR lower(email) = ? OR lower(id) = ? OR lower(username) = ?
       LIMIT 1`
    )
    .get(cleanId, cleanId, cleanId, dashedId) as unknown as DbUserRow | undefined;

  // 2. If not found and could be a student (by Student ID, Roll Number, or Full Name)
  if (!userRow && (!expectedRole || expectedRole === 'Student')) {
    const stuRow = await db
      .prepare(
        `SELECT * FROM students
         WHERE lower(id) = ? OR lower(rollNumber) = ? OR lower(portalUsername) = ? OR lower(fullName) = ?
            OR lower(id) = ? OR lower(portalUsername) = ?
         ORDER BY isDeleted ASC
         LIMIT 1`
      )
      .get(cleanId, cleanId, cleanId, cleanId, dashedId, dashedId) as unknown as DbStudentRow | undefined;

    if (stuRow) {
      userRow = await db
        .prepare("SELECT * FROM user_accounts WHERE linkedStudentId = ? AND role = 'Student' LIMIT 1")
        .get(stuRow.id) as unknown as DbUserRow | undefined;
    }
  }

  // 3. Also support Parent lookup by phone tail if Parent role
  if (!userRow && (!expectedRole || expectedRole === 'Parent')) {
    const normInput = cleanId.replace(/[\s+-]/g, '');
    if (normInput.length >= 6) {
      const allStudents = await db.prepare('SELECT * FROM students WHERE isDeleted = 0').all() as unknown as DbStudentRow[];
      const matchedParStu = allStudents.find((s) =>
        s.guardianPhone.replace(/[\s+-]/g, '').toLowerCase().endsWith(normInput)
      );
      if (matchedParStu) {
        userRow = await db
          .prepare('SELECT * FROM user_accounts WHERE id = ? LIMIT 1')
          .get(`USR-PAR-${matchedParStu.rollNumber}`) as unknown as DbUserRow | undefined;
      }
    }
  }

  if (!userRow) {
    await insertAuditLog({
      username: cleanId,
      user: cleanId,
      role: (expectedRole as UserRole) || 'Student',
      action: 'LOGIN_FAILED',
      module: 'Authentication',
      resource: 'auth/login',
      status: 'Failure',
      details: `Isku day gelitaan fashilmay: Akoon lama helin (${cleanId}).`,
      ipAddress,
    });
    registerLoginFailure(attemptKey);
    res.status(401).json({
      success: false,
      message: expectedRole
        ? `Lama helin akoon u diiwaangashan doorka "${expectedRole}" oo leh aqoonsigan "${identifier}".`
        : 'Aqoonsiga ama Furaha sirta ah ma saxna. Fadlan hubi xogtaada.',
    });
    return;
  }

  if (expectedRole && userRow.role !== expectedRole) {
    await insertAuditLog({
      studentId: userRow.linkedStudentId || undefined,
      username: userRow.username,
      user: `${userRow.fullName} (${userRow.username})`,
      role: userRow.role,
      action: 'LOGIN_FAILED',
      module: 'Authentication',
      resource: 'auth/login',
      status: 'Failure',
      details: `Isku day gelitaan door khaldan (${expectedRole} halkii uu ka ahaa ${userRow.role}).`,
      ipAddress,
    });
    res.status(403).json({
      success: false,
      message: `Akoonkan (${userRow.username}) wuxuu u diiwaangashan yahay doorka "${userRow.role}", ma aha "${expectedRole}".`,
    });
    return;
  }

  // Check linked student active/deleted/withdrawn status BEFORE password success grants access
  let linkedStudentRow: DbStudentRow | undefined;
  if (userRow.linkedStudentId) {
    linkedStudentRow = await db
      .prepare('SELECT * FROM students WHERE id = ?')
      .get(userRow.linkedStudentId) as unknown as DbStudentRow | undefined;
  }

  if (
    userRow.status === 'Deleted' ||
    (userRow.role === 'Student' && (!linkedStudentRow || linkedStudentRow.isDeleted === 1 || linkedStudentRow.status === 'Deleted'))
  ) {
    await insertAuditLog({
      studentId: userRow.linkedStudentId || undefined,
      username: userRow.username,
      user: `${userRow.fullName} (${userRow.username})`,
      role: userRow.role,
      action: 'LOGIN_FAILED',
      module: 'Authentication',
      resource: 'auth/login',
      status: 'Failure',
      details: `Gelitaan la diiday: Akoonka ardayga (${userRow.username}) waa la tirtiray (Deleted).`,
      ipAddress,
    });
    res.status(403).json({
      success: false,
      message: 'Akoonkan waa la tirtiray (Deleted) mana geli karo nidaamka.',
    });
    return;
  }

  if (
    userRow.status === 'Withdrawn' ||
    (userRow.role === 'Student' &&
      linkedStudentRow &&
      (linkedStudentRow.status === 'Withdrawn' || linkedStudentRow.status === 'Dropped'))
  ) {
    await insertAuditLog({
      studentId: userRow.linkedStudentId || undefined,
      username: userRow.username,
      user: `${userRow.fullName} (${userRow.username})`,
      role: userRow.role,
      action: 'LOGIN_FAILED',
      module: 'Authentication',
      resource: 'auth/login',
      status: 'Failure',
      details: `Gelitaan la diiday: Ardayga (${userRow.username}) waa laga saaray fasalka (Withdrawn).`,
      ipAddress,
    });
    res.status(403).json({
      success: false,
      message: 'Ardaygan waa laga saaray (Withdrawn). Portal-ka firfircoon ma furmi karo.',
    });
    return;
  }

  if (
    userRow.status === 'Deactivated' ||
    userRow.status === 'Suspended' ||
    (userRow.role === 'Student' && linkedStudentRow?.status === 'Suspended')
  ) {
    const label = userRow.status === 'Deactivated' ? 'la damiyay (Deactivated)' : 'la hakiyay (Suspended)';
    await insertAuditLog({
      studentId: userRow.linkedStudentId || undefined,
      username: userRow.username,
      user: `${userRow.fullName} (${userRow.username})`,
      role: userRow.role,
      action: 'LOGIN_FAILED',
      module: 'Authentication',
      resource: 'auth/login',
      status: 'Failure',
      details: `Gelitaan la diiday: Akoonka (${userRow.username}) waa ${label}.`,
      ipAddress,
    });
    res.status(403).json({
      success: false,
      message: `Akoonkan waa ${label}. Fadlan la xiriir Maamulka.`,
    });
    return;
  }

  if (!verifyPassword(cleanPass, userRow.passwordHash)) {
    await insertAuditLog({
      studentId: userRow.linkedStudentId || undefined,
      username: userRow.username,
      user: `${userRow.fullName} (${userRow.username})`,
      role: userRow.role,
      action: 'LOGIN_FAILED',
      module: 'Authentication',
      resource: 'auth/login',
      status: 'Failure',
      details: `Fure sir ah oo khaldan ayaa lagu isku dayay akoonka ${userRow.username}.`,
      ipAddress,
    });
    const left = registerLoginFailure(attemptKey);
    res.status(401).json({
      success: false,
      message:
        left > 0
          ? `Furaha sirta ah (Password) ma saxna. ${left} isku day ayaa kuu haray.`
          : 'Isku day badan oo khaldan. Akoonkan waa la xannibay 15 daqiiqo.',
    });
    return;
  }
  loginAttempts.delete(attemptKey);

  // Password-ka daciifka ah (tusaale "admin") -> waa in la beddelaa marka uu galo.
  // Ardayda: 6-da tiro ee dugsigu siiyay waa la oggol yahay (lama qasbo beddel).
  const isStudentPin = userRow.role === 'Student' && /^\d{6}$/.test(cleanPass);
  if (!isStudentPin && passwordPolicyError(cleanPass, userRow.username)) {
    await db.prepare('UPDATE user_accounts SET mustChangePassword = 1 WHERE id = ?').run(userRow.id);
  }

  const loginTime = new Date().toISOString().replace('T', ' ').substring(0, 19);
  if (!isBcryptHash(userRow.passwordHash)) {
    await db.prepare('UPDATE user_accounts SET passwordHash = ?, lastLoginAt = ?, updatedAt = datetime(\'now\') WHERE id = ?').run(
      hashPassword(cleanPass),
      loginTime,
      userRow.id
    );
  } else {
    await db.prepare('UPDATE user_accounts SET lastLoginAt = ?, updatedAt = datetime(\'now\') WHERE id = ?').run(
      loginTime,
      userRow.id
    );
  }
  const refreshedRow = await db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(userRow.id) as unknown as DbUserRow;
  const sanitizedUser = withPlatformFlag(sanitizeUser(refreshedRow), school);
  const token = signAuthToken({
    school: school.id === DEFAULT_SCHOOL_ID ? undefined : school.id,
    userId: refreshedRow.id,
    username: refreshedRow.username,
    role: refreshedRow.role,
    linkedStudentId: refreshedRow.linkedStudentId || undefined,
    tokenVersion: typeof refreshedRow.tokenVersion === 'number' ? refreshedRow.tokenVersion : 1,
  });

  await insertAuditLog({
    studentId: refreshedRow.linkedStudentId || undefined,
    username: refreshedRow.username,
    user: `${refreshedRow.fullName} (${refreshedRow.username})`,
    role: refreshedRow.role,
    action: 'LOGIN',
    module: 'Authentication',
    resource: 'auth/login',
    status: 'Success',
    details: `${refreshedRow.fullName} (${refreshedRow.role}) ayaa si rasmi ah u soo galay akoonkiisa.`,
    ipAddress,
  });

  res.json({
    success: true,
    message: `Si guul leh ayaad u soo gashay akoonkaaga (${refreshedRow.role})!`,
    token,
    user: sanitizedUser,
    student: linkedStudentRow ? sanitizeStudent(linkedStudentRow, Boolean(refreshedRow.mustChangePassword)) : undefined,
    mustChangePassword: Boolean(refreshedRow.mustChangePassword),
  });
}

app.post('/api/auth/logout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  if (req.authToken) {
    revokeAuthToken(req.authToken);
  }
  await insertAuditLog({
    studentId: user.linkedStudentId,
    username: user.username,
    user: `${user.fullName} (${user.username})`,
    role: user.role,
    action: 'LOGOUT',
    module: 'Authentication',
    resource: 'auth/logout',
    status: 'Success',
    details: `${user.fullName} (${user.username}) ayaa ka baxay nidaamka.`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  let student = undefined;
  if (user.linkedStudentId) {
    const stuRow = await db
      .prepare('SELECT * FROM students WHERE id = ? AND isDeleted = 0')
      .get(user.linkedStudentId) as unknown as DbStudentRow | undefined;
    if (stuRow) {
      student = sanitizeStudent(stuRow, user.mustChangePassword);
    }
  }
  res.json({ user, student });
});

// ============================================================
// SELF-SERVICE: qof kasta wuxuu beddeli karaa SAWIRKIISA oo keliya
// (ardayga iyo macallinka ma beddeli karaan xog kale)
// ============================================================
app.put('/api/me/photo', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  let photoUrl = typeof req.body?.photoUrl === 'string' ? req.body.photoUrl.trim() : '';
  const isDataImage = /^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(photoUrl);
  const isHttps = /^https:\/\/[^\s"'<>]+$/i.test(photoUrl);
  const isStoredFile = photoUrl.startsWith(FILES_ROUTE_PREFIX) && !/[\s"'<>]/.test(photoUrl);
  if (!photoUrl || (!isDataImage && !isHttps && !isStoredFile)) {
    res.status(400).json({ error: 'Sawirku ma saxna. Fadlan dooro sawir (JPG, PNG, WebP).' });
    return;
  }
  if (photoUrl.length > 1_500_000) {
    res.status(413).json({ error: 'Sawirku aad buu u weyn yahay. Dooro sawir ka yar.' });
    return;
  }

  // The image itself goes to Object Storage; the database keeps its short URL.
  photoUrl = await externalizeImages(photoUrl);
  await db.prepare("UPDATE user_accounts SET photoUrl = ?, updatedAt = datetime('now') WHERE id = ?").run(photoUrl, user.id);

  if (user.role === 'Student' && user.linkedStudentId) {
    await db.prepare("UPDATE students SET photoUrl = ?, updatedAt = datetime('now') WHERE id = ?").run(photoUrl, user.linkedStudentId);
  }
  if (user.role === 'Teacher' && user.linkedTeacherId) {
    const teachers = await getKv<Teacher[]>('teachers', []);
    await setKv(
      'teachers',
      teachers.map((t) => (t.id === user.linkedTeacherId ? { ...t, photoUrl } : t))
    );
  }

  await insertAuditLog({
    studentId: user.linkedStudentId || undefined,
    username: user.username,
    user: `${user.fullName} (${user.username})`,
    role: user.role,
    action: 'UPDATE',
    module: 'Profile',
    resource: `user:${user.id}:photo`,
    status: 'Success',
    details: `${user.fullName} wuxuu beddelay sawirka profile-kiisa.`,
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, photoUrl });
});

// ============================================================
// ROLE-SCOPED BOOTSTRAP
// ============================================================
// Liiska sharafta: 10-ka arday ee ugu sarreeya machadka.
app.get('/api/honor-roll', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [classes, subjects, allExams, allMarks, examYears] = await Promise.all([
      getKv<SchoolClass[]>('classes', []),
      getKv<Subject[]>('subjects', []),
      getKv<Examination[]>('exams', []),
      getKv<ExamMark[]>('marks', []),
      readExamYears(),
    ]);
    // Sanadka hadda; haddii weli natiijo cusub la'dahay, sanadkii ugu dambeeyay ee la xiray.
    const hasCurrent = allMarks.some((m) => !examYears[m.examId]);
    const lastYear = hasCurrent ? undefined : (await readYearIndex()).find((a) => allMarks.some((m) => examYears[m.examId] === a.year))?.year;
    const exams = allExams.filter((e) => examYears[e.id] === lastYear);
    const examSet = new Set(exams.map((e) => e.id));
    const marks = allMarks.filter((m) => examSet.has(m.examId));
    // Bille + Kal-ka dambe: dhammaan imtixaannada (Draft-ka EXAM-02 sidoo kale), sida posterka.
    const published = new Set(exams.map((e) => e.id));
    const rows = (await db
      .prepare("SELECT id, fullName, arabicName, gender, classId, shift FROM students WHERE isDeleted = 0 AND status = 'Active'")
      .all()) as unknown as Pick<DbStudentRow, 'id' | 'fullName' | 'arabicName' | 'gender' | 'classId' | 'shift'>[];
    const subjCount = new Map<string, number>();
    const subjClass = new Map<string, string>();
    for (const s of subjects) {
      subjCount.set(s.classId, (subjCount.get(s.classId) || 0) + 1);
      subjClass.set(s.id, s.classId);
    }
    // Fasalkii imtixaanka lagu galay (ardayga la dalacsiiyay fasalkiisa hadda waa mid kale)
    const sitting = makeSittingClass(subjects, classes);
    const marksOf = new Map<string, ExamMark[]>();
    for (const m of marks) marksOf.set(m.studentId, [...(marksOf.get(m.studentId) || []), m]);
    const classOf = new Map(rows.map((r) => [r.id, sitting(marksOf.get(r.id) || [], r.classId)] as const));
    // Maado kasta: bille + kal-ka dambe (ugu badnaan 100). Maadooyinka aan fasalka ka mid ahayn lama tiriyo.
    const perSubject = new Map<string, number>();
    for (const m of marks) {
      if (!published.has(m.examId)) continue;
      const cls = classOf.get(m.studentId);
      if (!cls || subjClass.get(m.subjectId) !== cls) continue;
      const key = m.studentId + '|' + m.subjectId;
      perSubject.set(key, (perSubject.get(key) || 0) + (Number(m.marksObtained) || 0));
    }
    const totals = new Map<string, number>();
    for (const [key, v] of perSubject) {
      const sid = key.split('|')[0];
      totals.set(sid, (totals.get(sid) || 0) + Math.min(100, v));
    }
    const list = rows
      .filter((r) => totals.has(r.id) && (subjCount.get(classOf.get(r.id)!) || 0) > 0)
      .map((r) => {
        const cid = classOf.get(r.id)!;
        const cls = classes.find((c) => c.id === cid);
        const pct = (totals.get(r.id)! / ((subjCount.get(cid) || 1) * 100)) * 100;
        return {
          studentId: r.id,
          fullName: r.fullName,
          arabicName: r.arabicName,
          gender: r.gender,
          className: cls?.name || '',
          shift: (cid === r.classId ? r.shift : cls?.shift) || cls?.shift || '',
          percentage: Math.round(pct * 10) / 10,
        };
      })
      .sort((a, b) => b.percentage - a.percentage);
    let rank = 0;
    let prev: number | null = null;
    const top = list.slice(0, 10).map((s, i) => {
      if (s.percentage !== prev) { rank = i + 1; prev = s.percentage; }
      return { ...s, rank };
    });
    res.json({ top, publishedExams: published.size });
  } catch (err) {
    console.error('honor-roll error', err);
    res.status(500).json({ error: 'Liiska sharafta lama soo saari karo.' });
  }
});

app.get('/api/bootstrap', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  // Independent reads: run them together instead of one round trip after another.
  const [
    settings,
    classes,
    subjects,
    teachers,
    attendance,
    exams,
    marks,
    feeStructures,
    invoices,
    payments,
    incomes,
    expenses,
    staff,
    leaveRequests,
    payroll,
    timetable,
    announcements,
    tickets,
    rbacPolicies,
    examYears,
  ] = await Promise.all([
    getKv<SchoolSettings>('settings', {} as SchoolSettings),
    getKv<SchoolClass[]>('classes', []),
    getKv<Subject[]>('subjects', []),
    getKv<Teacher[]>('teachers', []),
    getKv<AttendanceRecord[]>('attendance', []),
    getKv<Examination[]>('exams', []),
    getKv<ExamMark[]>('marks', []),
    getKv<FeeStructure[]>('feeStructures', []),
    getKv<StudentInvoice[]>('invoices', []),
    getKv<FeePayment[]>('payments', []),
    getKv<IncomeRecord[]>('incomes', []),
    getKv<ExpenseVoucher[]>('expenses', []),
    getKv<StaffMember[]>('staff', []),
    getKv<StaffLeaveRequest[]>('leaveRequests', []),
    getKv<PayrollRecord[]>('payroll', []),
    getKv<TimetableSlot[]>('timetable', []),
    getKv<Announcement[]>('announcements', []),
    getKv<SupportTicket[]>('tickets', []),
    getKv<RbacPermissionPolicy[]>('rbacPolicies', DEFAULT_RBAC_POLICIES),
    readExamYears(),
  ]);

  if (user.role === 'Student' || user.role === 'Parent') {
    const scopedIds =
      user.role === 'Parent'
        ? user.linkedStudentIds && user.linkedStudentIds.length > 0
          ? user.linkedStudentIds
          : user.linkedStudentId
          ? [user.linkedStudentId]
          : []
        : user.linkedStudentId
        ? [user.linkedStudentId]
        : [];

    const studentRows = scopedIds.length
      ? (await db
          .prepare(
            `SELECT * FROM students WHERE isDeleted = 0 AND id IN (${scopedIds.map(() => '?').join(',')})`
          )
          .all(...scopedIds) as unknown as DbStudentRow[])
      : [];

    const userLookupRows = scopedIds.length
      ? (await db
          .prepare(
            `SELECT linkedStudentId, mustChangePassword FROM user_accounts WHERE linkedStudentId IN (${scopedIds.map(() => '?').join(',')})`
          )
          .all(...scopedIds) as unknown as { linkedStudentId: string; mustChangePassword: number }[])
      : [];
    const mustChangeMap = new Map(userLookupRows.map((r) => [r.linkedStudentId, Boolean(r.mustChangePassword)]));

    const scopedStudents = studentRows.map((r) => sanitizeStudent(r, mustChangeMap.get(r.id)));
    const scopedClassIds = new Set(scopedStudents.map((s) => s.classId));
    const publishedExamIds = new Set(exams.filter((e) => e.status === 'Published').map((e) => e.id));

    res.json({
      user,
      examYears,
      settings,
      classes,
      subjects,
      teachers: teachers.map((t) => ({
        id: t.id,
        fullName: t.fullName,
        arabicName: t.arabicName,
        specialization: t.specialization,
      })),
      students: scopedStudents,
      attendance: attendance.filter((a) => scopedIds.includes(a.studentId)),
      exams: exams.filter((e) => e.status === 'Published'),
      marks: marks.filter((m) => scopedIds.includes(m.studentId) && publishedExamIds.has(m.examId)),
      feeStructures,
      invoices: invoices.filter((i) => scopedIds.includes(i.studentId)),
      payments: payments.filter((p) => scopedIds.includes(p.studentId)),
      incomes: [],
      expenses: [],
      staff: [],
      leaveRequests: [],
      payroll: [],
      timetable: timetable.filter((t) => scopedClassIds.has(t.classId)),
      announcements: announcements.filter(
        (a) =>
          a.targetAudience === 'All' ||
          a.targetAudience === 'Students' ||
          (user.role === 'Parent' && a.targetAudience === 'Parents')
      ),
      tickets: tickets.filter(
        (t) =>
          t.requesterEmail.toLowerCase() === user.email.toLowerCase() ||
          t.requesterName.toLowerCase() === user.fullName.toLowerCase()
      ),
      auditLogs: [],
      userAccounts: [],
      staffAttendance: [],
      examCardBatches: [],
      examCards: [],
      rbacPolicies: rbacPolicies.filter((p) => p.role === user.role),
    });
    return;
  }

  const activeStudentsRows = await db
    .prepare('SELECT * FROM students WHERE isDeleted = 0 ORDER BY id DESC')
    .all() as unknown as DbStudentRow[];
  const studentFlags = await db
    .prepare("SELECT linkedStudentId, mustChangePassword FROM user_accounts WHERE role = 'Student'")
    .all() as unknown as { linkedStudentId: string | null; mustChangePassword: number }[];
  const flagMap = new Map(studentFlags.map((f) => [f.linkedStudentId || '', Boolean(f.mustChangePassword)]));
  const allStudents = activeStudentsRows.map((r) => sanitizeStudent(r, flagMap.get(r.id)));

  // Role-isolated Teacher bootstrap (never leaks finance, staff, invoices, expenses, or unrelated classes)
  if (user.role === 'Teacher') {
    const { classIds: assignedClassIds, subjectIds: assignedSubjectIds, slotIds: assignedSlotIds } = await getTeacherAssignedScope(user.linkedTeacherId, user.id);
    // Macallinka leh rukhsadda 'students:create' wuxuu u baahan yahay dhammaan fasallada si uu arday ugu diiwaangeliyo.
    const canCreateStudents = hasGrant(user, 'students:create') || hasGrant(user, 'students:view_all');
    const hasClassAccess = Array.isArray(((await getKv<Record<string, string[]>>('classAccess', {}))[user.id]));
    const scopedClasses = canCreateStudents && !hasClassAccess
      ? classes
      : assignedClassIds.size > 0
      ? classes.filter((c) => assignedClassIds.has(c.id))
      : [];
    const canSeeAllStudents = hasGrant(user, 'students:view_all');
    const canEditStudents = hasGrant(user, 'students:edit');
    const scopedStudents = allStudents
      .filter((s) => canSeeAllStudents || assignedClassIds.has(s.classId))
      .map((s) =>
        canEditStudents
          ? s
          : {
              ...s,
              guardianPhone: '',
              emergencyContact: '',
              notes: undefined,
            }
      );
    const scopedStudentIds = new Set(scopedStudents.map((s) => s.id));
    const scopedSubjects = subjects.filter((s) => assignedSubjectIds.has(s.id));
    const teacherTimetable = timetable.filter((t) => assignedSlotIds.has(t.id));

    res.json({
      user,
      examYears,
      settings,
      classes: scopedClasses,
      subjects: scopedSubjects,
      teachers: teachers
        .filter((t) => t.id === user.linkedTeacherId)
        .map((t) => ({
          id: t.id,
          fullName: t.fullName,
          arabicName: t.arabicName,
          specialization: t.specialization,
          status: t.status,
        })),
      students: scopedStudents,
      attendance: attendance.filter((a) => scopedStudentIds.has(a.studentId)),
      exams,
      marks: marks.filter((m) => scopedStudentIds.has(m.studentId) && assignedSubjectIds.has(m.subjectId)),
      feeStructures: [],
      invoices: [],
      payments: [],
      incomes: [],
      expenses: [],
      staff: [],
      leaveRequests: [],
      payroll: [],
      timetable: teacherTimetable,
      announcements: [],
      tickets: [],
      auditLogs: [],
      userAccounts: [],
      staffAttendance: [],
      examCardBatches: [],
      examCards: [],
      rbacPolicies: rbacPolicies.filter((p) => p.role === 'Teacher'),
    });
    return;
  }

  // Institute read-only overview bootstrap (academic & overview only; no finance/HR/admin mutations)
  if (user.role === 'Institute') {
    res.json({
      user,
      examYears,
      settings,
      classes,
      subjects,
      teachers: teachers.map((t) => ({ ...t, salary: 0 })),
      students: allStudents.map((s) => ({ ...s, notes: undefined })),
      attendance,
      exams,
      marks,
      feeStructures: [],
      invoices: [],
      payments: [],
      incomes: [],
      expenses: [],
      staff: [],
      leaveRequests: [],
      payroll: [],
      timetable,
      announcements: announcements.filter((a) => a.targetAudience === 'All' || a.targetAudience === 'Staff'),
      tickets: tickets.filter(
        (t) =>
          t.requesterEmail.toLowerCase() === user.email.toLowerCase() ||
          t.requesterName.toLowerCase() === user.fullName.toLowerCase()
      ),
      auditLogs: [],
      userAccounts: [],
      staffAttendance: [],
      examCardBatches: [],
      examCards: [],
      rbacPolicies: rbacPolicies.filter((p) => p.role === 'Institute'),
    });
    return;
  }

  const isFinanceRole = ['Super Admin', 'Administrator', 'Accountant'].includes(user.role);
  const isFeesRole = ['Super Admin', 'Administrator', 'Accountant', 'Receptionist'].includes(user.role);
  const isAcademicRole = ['Super Admin', 'Administrator', 'Academic Manager'].includes(user.role);
  const isHrRole = ['Super Admin', 'Administrator', 'HR Manager'].includes(user.role);
  const canViewStudents = isAcademicRole || isFinanceRole || isFeesRole;

  const userRows = ACCOUNT_ADMIN_ROLES.includes(user.role)
    ? (await db.prepare("SELECT * FROM user_accounts WHERE status != 'Deleted' ORDER BY id ASC").all() as unknown as DbUserRow[])
    : [];
  const userAccounts = userRows.map(sanitizeUser);
  const auditLogs = ACCOUNT_ADMIN_ROLES.includes(user.role)
    ? (await db.prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC, id DESC LIMIT 500').all() as unknown as AuditLog[])
    : isAcademicRole
    ? (await db
        .prepare("SELECT * FROM audit_logs WHERE module != 'Accounts & RBAC' ORDER BY timestamp DESC, id DESC LIMIT 250")
        .all() as unknown as AuditLog[])
    : [];

  const staffAttendance = STAFF_ATTENDANCE_ROLES.includes(user.role)
    ? (await db.prepare('SELECT * FROM staff_attendance ORDER BY date DESC, personName ASC').all() as unknown as StaffAttendanceRecord[])
    : [];

  const examCardBatches = EXAM_CARD_ROLES.includes(user.role)
    ? (await db.prepare('SELECT * FROM exam_card_batches WHERE isDeleted = 0 ORDER BY createdAt DESC').all() as unknown as ExamCardBatch[])
    : [];
  const examCards = EXAM_CARD_ROLES.includes(user.role)
    ? ((await db
        .prepare('SELECT * FROM exam_cards WHERE isDeleted = 0 ORDER BY className ASC, rollNumber ASC')
        .all())
        .map((r: any) => ({ ...r, isDeleted: Boolean(r.isDeleted) })) as ExamCard[])
    : [];

  const safeTeachers =
    isHrRole || isFinanceRole
      ? teachers
      : teachers.map((t) => ({ ...t, salary: 0 }));

  res.json({
    user,
    examYears,
    settings,
    classes,
    subjects,
    teachers: safeTeachers,
    students: canViewStudents ? allStudents : [],
    attendance: isAcademicRole || user.role === 'Receptionist' ? attendance : [],
    exams: isAcademicRole ? exams : [],
    marks: isAcademicRole ? marks : [],
    feeStructures: isFeesRole ? feeStructures : [],
    invoices: isFeesRole ? invoices : [],
    payments: isFeesRole ? payments : [],
    incomes: isFinanceRole ? incomes : [],
    expenses: isFinanceRole ? expenses : [],
    staff: isHrRole || isFinanceRole ? staff : [],
    leaveRequests: isHrRole ? leaveRequests : leaveRequests.filter((lr) => lr.staffId === user.linkedStaffId),
    payroll: isHrRole || isFinanceRole ? payroll : [],
    timetable,
    timetableConfig: await getKv<unknown>('timetableConfig', null),
    classAccess: await getKv<unknown>('classAccess', {}),
    announcements,
    tickets,
    auditLogs,
    userAccounts,
    staffAttendance,
    examCardBatches,
    examCards,
    rbacPolicies:
      user.role === 'Super Admin' || user.role === 'Administrator'
        ? rbacPolicies
        : rbacPolicies.filter((p) => p.role === user.role),
  });
});

// ============================================================
// STUDENT MANAGEMENT ENDPOINTS (STRICT BACKEND RBAC)
// ============================================================
app.get('/api/students', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;

  if (user.role === 'HR Manager') {
    await recordUnauthorizedAccess(req, 'Students', '/api/students', `HR Manager ${user.username} tried listing students.`);
    res.status(403).json({ error: 'Forbidden: HR Manager ma laha oggolaanshaha diiwaanka ardayda.' });
    return;
  }

  if (user.role === 'Student') {
    if (req.query.all === 'true') {
      await recordUnauthorizedAccess(
        req,
        'Students',
        '/api/students?all=true',
        `Ardayga ${user.username} ayaa isku dayay inuu soo saaro liiska dhammaan ardayda.`
      );
      res.status(403).json({ error: 'Forbidden: Ardaygu ma arki karo liiska ardayda kale.' });
      return;
    }
    const ownRow = user.linkedStudentId
      ? (await db
          .prepare('SELECT * FROM students WHERE id = ? AND isDeleted = 0')
          .get(user.linkedStudentId) as unknown as DbStudentRow | undefined)
      : undefined;
    res.json(ownRow ? [sanitizeStudent(ownRow, user.mustChangePassword)] : []);
    return;
  }

  if (user.role === 'Parent') {
    const ids = user.linkedStudentIds || (user.linkedStudentId ? [user.linkedStudentId] : []);
    if (ids.length === 0) {
      res.json([]);
      return;
    }
    const rows = await db
      .prepare(`SELECT * FROM students WHERE isDeleted = 0 AND id IN (${ids.map(() => '?').join(',')})`)
      .all(...ids) as unknown as DbStudentRow[];
    res.json(rows.map((r) => sanitizeStudent(r)));
    return;
  }

  let rows = await db
    .prepare('SELECT * FROM students WHERE isDeleted = 0 ORDER BY id DESC')
    .all() as unknown as DbStudentRow[];

  if (user.role === 'Teacher' && !hasGrant(user, 'students:view_all')) {
    const { classIds } = await getTeacherAssignedScope(user.linkedTeacherId, user.id);
    rows = rows.filter((r) => classIds.has(r.classId));
  }

  const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
  const activeOnly = req.query.activeOnly === 'true';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

  if (activeOnly) {
    rows = rows.filter((r) => r.status === 'Active');
  } else if (statusFilter && statusFilter !== 'all') {
    rows = rows.filter((r) => r.status === statusFilter);
  }

  if (search) {
    rows = rows.filter(
      (r) =>
        r.fullName.toLowerCase().includes(search) ||
        r.id.toLowerCase().includes(search) ||
        r.rollNumber.toLowerCase().includes(search) ||
        r.portalUsername.toLowerCase().includes(search)
    );
  }

  const studentFlags = await db
    .prepare("SELECT linkedStudentId, mustChangePassword FROM user_accounts WHERE role = 'Student'")
    .all() as unknown as { linkedStudentId: string | null; mustChangePassword: number }[];
  const flagMap = new Map(studentFlags.map((f) => [f.linkedStudentId || '', Boolean(f.mustChangePassword)]));

  res.json(
    rows.map((r) => {
      const stu = sanitizeStudent(r, flagMap.get(r.id));
      if (user.role === 'Teacher' && !hasGrant(user, 'students:edit')) {
        return { ...stu, guardianPhone: '', emergencyContact: '', notes: undefined };
      }
      if (user.role === 'Institute') {
        return { ...stu, notes: undefined };
      }
      return stu;
    })
  );
});

app.get('/api/students/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const user = req.authUser!;
  if (user.role === 'HR Manager') {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  if (!await assertStudentOrAdminOwnership(req, res, id, 'Students')) return;

  const row = await db
    .prepare('SELECT * FROM students WHERE id = ? AND isDeleted = 0')
    .get(id) as unknown as DbStudentRow | undefined;

  if (!row) {
    res.status(404).json({ error: 'Ardayga lama helin.' });
    return;
  }

  if (user.role === 'Teacher' && !hasGrant(user, 'students:view_all')) {
    const { classIds } = await getTeacherAssignedScope(user.linkedTeacherId, user.id);
    if (!classIds.has(row.classId)) {
      await recordUnauthorizedAccess(req, 'Students', `student:${id}`, `Teacher ${user.username} tried viewing unassigned student ${id}.`);
      res.status(403).json({ error: 'Forbidden: Macallinku wuxuu eegi karaa ardayda fasalladiisa oo kaliya.' });
      return;
    }
  }

  const acc = await db
    .prepare('SELECT mustChangePassword FROM user_accounts WHERE linkedStudentId = ?')
    .get(id) as { mustChangePassword: number } | undefined;

  const experience = calculateStudentExperience(row.admissionDate);
  const stu = sanitizeStudent(row, acc ? Boolean(acc.mustChangePassword) : undefined);
  if (user.role === 'Teacher' && !hasGrant(user, 'students:edit')) {
    res.json({ ...stu, guardianPhone: '', emergencyContact: '', notes: undefined, experience });
    return;
  }
  res.json({
    ...stu,
    experience,
  });
});

app.post(
  '/api/students',
  requireAuth,
  requireRolesOrPermission(['Super Admin', 'Administrator', 'Academic Manager', 'Receptionist'], 'students:create', 'Students'),
  async (req: AuthenticatedRequest, res: Response) => {
    const body = req.body || {};
    if (!body.fullName || !body.guardianPhone) {
      res.status(400).json({ error: 'Magaca buuxa iyo taleefanka waalidka waa qasab.' });
      return;
    }

    const { student } = await createStudentWithAccount(body);
    const actor = req.authUser!;

    await insertAuditLog({
      studentId: student.id,
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'CREATE',
      module: 'Students',
      resource: `student:${student.id}`,
      status: 'Success',
      details: `Waxaa la diiwaangeliyay arday cusub: ${student.fullName} (${student.id} · Username: ${student.portalUsername})`,
      ipAddress: getClientIp(req),
    });

    res.status(201).json(student);
  }
);

app.post(
  '/api/students/batch',
  requireAuth,
  requireRolesOrPermission(['Super Admin', 'Administrator', 'Academic Manager', 'Receptionist'], 'students:create', 'Students'),
  async (req: AuthenticatedRequest, res: Response) => {
    const items = Array.isArray(req.body?.students) ? req.body.students : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'Ma jiraan arday la soo gelinayo.' });
      return;
    }

    // One at a time (each new ID depends on the previous one), all-or-nothing.
    const created = await db.transaction(async () => {
      const list = [];
      for (const item of items) list.push((await createStudentWithAccount(item)).student);
      return list;
    });
    const actor = req.authUser!;

    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'CREATE',
      module: 'Students',
      resource: 'students/batch',
      status: 'Success',
      details: `Waxaa Excel lagu soo geliyay ${created.length} arday oo cusub.`,
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ created });
  }
);

const STUDENT_FIELD_LABELS: Record<string, string> = {
  rollNumber: 'Roll No',
  fullName: 'Magaca',
  arabicName: 'Magaca Carabiga',
  gender: 'Jinsiga',
  birthDate: 'Taariikhda dhalashada',
  classId: 'Fasalka',
  section: 'Qaybta',
  shift: 'Xilliga',
  admissionDate: 'Taariikhda diiwaangelinta',
  status: 'Xaaladda',
  photoUrl: 'Sawirka',
  bloodGroup: 'Dhiigga',
  guardianName: 'Waalidka',
  guardianPhone: 'Taleefanka waalidka',
  guardianRelation: 'Xiriirka waalidka',
  guardianAddress: 'Cinwaanka',
  emergencyContact: 'Taleefanka degdegga',
  notes: 'Xusuusin',
  idCardIssueDate: 'ID bixinta',
  idCardExpiryDate: 'ID dhicitaanka',
  idCardStatus: 'ID xaaladda',
};

/** Qoraal gaaban oo sheegaya waxa isbeddelay: "Fasalka: A → B; Taleefanka: X → Y". */
function describeStudentChanges(before: DbStudentRow, after: DbStudentRow): string {
  const parts: string[] = [];
  for (const [key, label] of Object.entries(STUDENT_FIELD_LABELS)) {
    const a = String((before as unknown as Record<string, unknown>)[key] ?? '');
    const b = String((after as unknown as Record<string, unknown>)[key] ?? '');
    if (a === b) continue;
    if (key === 'photoUrl') {
      parts.push('Sawirka waa la beddelay');
      continue;
    }
    const short = (v: string) => (v.length > 60 ? `${v.slice(0, 57)}…` : v || '—');
    parts.push(`${label}: ${short(a)} → ${short(b)}`);
  }
  return parts.length ? parts.join('; ') : 'wax lama beddelin';
}

const handleUpdateStudent = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const existing = await db
    .prepare('SELECT * FROM students WHERE id = ? AND isDeleted = 0')
    .get(id) as unknown as DbStudentRow | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Ardayga lama helin.' });
    return;
  }

  const editor = req.authUser!;
  if (editor.role === 'Teacher' && !hasGrant(editor, 'students:view_all')) {
    const { classIds } = await getTeacherAssignedScope(editor.linkedTeacherId, editor.id);
    if (!classIds.has(existing.classId)) {
      res.status(403).json({ error: 'Forbidden: Macallinku wuxuu wax ka beddeli karaa ardayda fasalladiisa oo kaliya.' });
      return;
    }
  }

  const updates = req.body || {};
  if (updates.photoUrl) updates.photoUrl = await externalizeImages(updates.photoUrl);
  const nextFullName = typeof updates.fullName === 'string' && updates.fullName.trim() ? updates.fullName.trim() : existing.fullName;
  const nextAdmissionDate = updates.admissionDate || existing.admissionDate;
  const nextIssueDate = updates.idCardIssueDate || existing.idCardIssueDate || nextAdmissionDate;
  const nextExpiryDate =
    updates.idCardExpiryDate ||
    (updates.admissionDate && updates.admissionDate !== existing.admissionDate
      ? calculateSixYearExpiry(updates.admissionDate)
      : existing.idCardExpiryDate);

  let nextStatus = updates.status || existing.status;
  if (nextStatus === 'Dropped') nextStatus = 'Withdrawn';

  await db.prepare(`
    UPDATE students SET
      rollNumber = ?,
      fullName = ?,
      arabicName = ?,
      gender = ?,
      birthDate = ?,
      classId = ?,
      section = ?,
      shift = ?,
      admissionDate = ?,
      status = ?,
      photoUrl = ?,
      bloodGroup = ?,
      guardianName = ?,
      guardianPhone = ?,
      guardianRelation = ?,
      guardianAddress = ?,
      emergencyContact = ?,
      notes = ?,
      idCardIssueDate = ?,
      idCardExpiryDate = ?,
      idCardStatus = ?,
      updatedAt = datetime('now')
    WHERE id = ?
  `).run(
    updates.rollNumber ?? existing.rollNumber,
    nextFullName,
    updates.arabicName ?? existing.arabicName,
    updates.gender ?? existing.gender,
    updates.birthDate ?? existing.birthDate,
    updates.classId ?? existing.classId,
    updates.section ?? existing.section,
    updates.shift ?? existing.shift,
    nextAdmissionDate,
    nextStatus,
    updates.photoUrl ?? existing.photoUrl,
    updates.bloodGroup ?? existing.bloodGroup,
    updates.guardianName ?? existing.guardianName,
    updates.guardianPhone ?? existing.guardianPhone,
    updates.guardianRelation ?? existing.guardianRelation,
    updates.guardianAddress ?? existing.guardianAddress,
    updates.emergencyContact ?? existing.emergencyContact,
    updates.notes ?? existing.notes,
    nextIssueDate,
    nextExpiryDate,
    updates.idCardStatus ?? existing.idCardStatus,
    id
  );

  // Sync linked user account status & name
  const accountStatus =
    nextStatus === 'Withdrawn'
      ? 'Withdrawn'
      : nextStatus === 'Suspended'
      ? 'Suspended'
      : 'Active';

  await db.prepare(`
    UPDATE user_accounts SET fullName = ?, photoUrl = ?, status = ?, updatedAt = datetime('now')
    WHERE linkedStudentId = ?
  `).run(nextFullName, updates.photoUrl ?? existing.photoUrl, accountStatus, id);

  const actor = req.authUser!;
  const updatedRowForDiff = (await db.prepare('SELECT * FROM students WHERE id = ?').get(id)) as unknown as DbStudentRow;
  await insertAuditLog({
    studentId: id,
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: 'UPDATE',
    module: 'Students',
    resource: `student:${id}`,
    status: 'Success',
    details: `${actor.fullName} (${actor.username}) ayaa wax ka beddelay ardayga ${nextFullName} (${id}): ${describeStudentChanges(existing, updatedRowForDiff)}`,
    ipAddress: getClientIp(req),
  });

  const updatedRow = await db.prepare('SELECT * FROM students WHERE id = ?').get(id) as unknown as DbStudentRow;
  res.json(sanitizeStudent(updatedRow));
};

app.put(
  '/api/students/:id',
  requireAuth,
  requireRolesOrPermission(ADMIN_ROLES, 'students:edit', 'Students'),
  handleUpdateStudent
);
app.patch(
  '/api/students/:id',
  requireAuth,
  requireRolesOrPermission(ADMIN_ROLES, 'students:edit', 'Students'),
  handleUpdateStudent
);

// DELETE Student (Safe soft-delete by default; optional ?permanent=true if no financial/exam history)
app.delete(
  '/api/students/:id',
  requireAuth,
  requireRoles(ADMIN_ROLES, 'Students'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const actor = req.authUser!;
    const existing = await db
      .prepare('SELECT * FROM students WHERE id = ?')
      .get(id) as unknown as DbStudentRow | undefined;

    if (!existing || existing.isDeleted === 1) {
      res.status(404).json({ error: 'Ardayga lama helin ama horay ayaa loo tirtiray.' });
      return;
    }

    const permanent = req.query.permanent === 'true';
    if (permanent) {
      if (!ACCOUNT_ADMIN_ROLES.includes(actor.role)) {
        await recordUnauthorizedAccess(
          req,
          'Students',
          `student:${id}?permanent=true`,
          `Isku day tirtirid joogto ah oo aan la oggolayn (${actor.username}).`
        );
        res.status(403).json({ error: 'Forbidden: Super Admin/Administrator oo kaliya ayaa samayn kara permanent delete.' });
        return;
      }
      const marks = await getKv<ExamMark[]>('marks', []);
      const invoices = await getKv<StudentInvoice[]>('invoices', []);
      const payments = await getKv<FeePayment[]>('payments', []);
      const hasHistory =
        marks.some((m) => m.studentId === id) ||
        invoices.some((i) => i.studentId === id) ||
        payments.some((p) => p.studentId === id);

      if (hasHistory) {
        res.status(409).json({
          error: 'Ardaygan wuxuu leeyahay diiwaan imtixaan/maaliyadeed; waxaa la adeegsanayaa soft-delete si taariikhda loo ilaaliyo.',
        });
        return;
      }

      await db.prepare('DELETE FROM user_accounts WHERE linkedStudentId = ?').run(id);
      await db.prepare('DELETE FROM students WHERE id = ?').run(id);
    } else {
      const deletedAt = new Date().toISOString();
      await db.prepare(`
        UPDATE students
        SET isDeleted = 1, status = 'Deleted', deletedAt = ?, deletedBy = ?, updatedAt = datetime('now')
        WHERE id = ?
      `).run(deletedAt, actor.username, id);

      await db.prepare(`
        UPDATE user_accounts
        SET status = 'Deleted', updatedAt = datetime('now')
        WHERE linkedStudentId = ?
      `).run(id);
    }

    await insertAuditLog({
      studentId: id,
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'DELETE',
      module: 'Students',
      resource: `student:${id}`,
      status: 'Success',
      details: `Ardayga ${existing.fullName} (${id}) waxaa tirtiray ${actor.fullName} (${actor.username}) taariikhda ${new Date().toISOString().substring(0, 10)}.`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, id, deletedBy: actor.username });
  }
);

// DROP / WITHDRAW Student (Separate operation from DELETE - preserves history, sets Withdrawn)
const handleDropStudent = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const actor = req.authUser!;
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

  const existing = await db
    .prepare('SELECT * FROM students WHERE id = ? AND isDeleted = 0')
    .get(id) as unknown as DbStudentRow | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Ardayga lama helin.' });
    return;
  }

  const nextNotes = reason
    ? `${existing.notes ? existing.notes + ' | ' : ''}Withdrawn: ${reason}`
    : existing.notes;

  await db.prepare(`
    UPDATE students
    SET status = 'Withdrawn', notes = ?, updatedAt = datetime('now')
    WHERE id = ?
  `).run(nextNotes, id);

  await db.prepare(`
    UPDATE user_accounts
    SET status = 'Withdrawn', updatedAt = datetime('now')
    WHERE linkedStudentId = ?
  `).run(id);

  await insertAuditLog({
    studentId: id,
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: 'DROP',
    module: 'Students',
    resource: `student:${id}`,
    status: 'Success',
    details: `Ardayga ${existing.fullName} (${id}) waxaa laga dhigay Withdrawn (Dropped). Xogta taariikhiga ah waa la ilaaliyay.${reason ? ' Sababta: ' + reason : ''}`,
    ipAddress: getClientIp(req),
  });

  const updated = await db.prepare('SELECT * FROM students WHERE id = ?').get(id) as unknown as DbStudentRow;
  res.json(sanitizeStudent(updated));
};

app.post('/api/students/:id/drop', requireAuth, requireRoles(ADMIN_ROLES, 'Students'), handleDropStudent);
app.post('/api/students/:id/withdraw', requireAuth, requireRoles(ADMIN_ROLES, 'Students'), handleDropStudent);

app.post(
  '/api/students/:id/restore',
  requireAuth,
  requireRoles(ADMIN_ROLES, 'Students'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const actor = req.authUser!;
    const existing = await db
      .prepare('SELECT * FROM students WHERE id = ? AND isDeleted = 0')
      .get(id) as unknown as DbStudentRow | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Ardayga lama helin.' });
      return;
    }

    await db.prepare(`UPDATE students SET status = 'Active', updatedAt = datetime('now') WHERE id = ?`).run(id);
    await db.prepare(`UPDATE user_accounts SET status = 'Active', updatedAt = datetime('now') WHERE linkedStudentId = ?`).run(id);

    await insertAuditLog({
      studentId: id,
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'RESTORE',
      module: 'Students',
      resource: `student:${id}`,
      status: 'Success',
      details: `Ardayga ${existing.fullName} (${id}) dib ayaa loo hawlgeliyay (Active).`,
      ipAddress: getClientIp(req),
    });

    const updated = await db.prepare('SELECT * FROM students WHERE id = ?').get(id) as unknown as DbStudentRow;
    res.json(sanitizeStudent(updated));
  }
);

// ADMIN PASSWORD RESET FOR STUDENT
const handleAdminResetPassword = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const actor = req.authUser!;
  const requestedTemp = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';
  // Furaha bilowga ah ee ardayda waa 'admin'; ardaygu waa in uu beddelo marka uu soo galo (mustChangePassword = 1).
  // Dugsiyada cusub: 6 tiro oo random ah halkii 'admin'.
  const tempPassword = requestedTemp || (inDefaultSchool() ? 'admin' : generatePin());

  const stuRow = await db
    .prepare('SELECT * FROM students WHERE id = ? AND isDeleted = 0')
    .get(id) as unknown as DbStudentRow | undefined;

  if (!stuRow) {
    res.status(404).json({ error: 'Ardayga lama helin.' });
    return;
  }
  if (requestedTemp) {
    const policyErr = passwordPolicyError(requestedTemp, stuRow.portalUsername);
    if (policyErr) {
      res.status(400).json({ error: policyErr });
      return;
    }
  }

  let accRow = await db
    .prepare('SELECT * FROM user_accounts WHERE linkedStudentId = ?')
    .get(id) as unknown as DbUserRow | undefined;

  if (!accRow) {
    const uniqueUsername = stuRow.portalUsername || generateMachadStudentUsername(stuRow.id);
    await db.prepare(`
      INSERT INTO user_accounts (
        id, username, email, passwordHash, fullName, role, photoUrl,
        linkedStudentId, mustChangePassword, status
      ) VALUES (?, ?, ?, ?, ?, 'Student', ?, ?, 1, 'Active')
    `).run(
      `USR-${stuRow.id}`,
      uniqueUsername,
      `${stuRow.id.toLowerCase()}@student.${accountEmailDomain()}`,
      hashPassword(tempPassword),
      stuRow.fullName,
      stuRow.photoUrl,
      stuRow.id
    );
  }
  // Akoon kasta oo ardaygan ku xiran (linkedStudentId, username = portalUsername ama id-ga) — dhammaan la cusboonaysii,
  // si login-ku (oo raadiya username) uusan u helin akoon kale oo aan la reset-gareyn.
  const portal = (stuRow.portalUsername || generateMachadStudentUsername(stuRow.id)).toLowerCase();
  await db.prepare(`
    UPDATE user_accounts
    SET passwordHash = ?, tempPasswordEnc = ?, mustChangePassword = 1, tokenVersion = tokenVersion + 1, updatedAt = datetime('now')
    WHERE role = 'Student' AND (linkedStudentId = ? OR lower(username) = ? OR lower(username) = ?)
  `).run(hashPassword(tempPassword), sealTempPassword(tempPassword), id, portal, id.toLowerCase());
  // Isku-dayadii khaldanaa ee ardaygan (xannibaadda) tirtir
  for (const k of Array.from(loginAttempts.keys())) {
    const who = k.split('|')[0];
    if (who === portal || who === id.toLowerCase() || who === String(stuRow.rollNumber || '').toLowerCase()) loginAttempts.delete(k);
  }

  await insertAuditLog({
    studentId: id,
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: 'PASSWORD_RESET',
    module: 'Student Accounts',
    resource: `student:${id}`,
    status: 'Success',
    details: `Maamulka (${actor.username}) ayaa dib u dejiyay furaha sirta ah ee ardayga ${stuRow.fullName} (${id}). Waxaa lagu qasbi doonaa beddelaad marka uu soo galo.`,
    ipAddress: getClientIp(req),
  });

  res.json({
    success: true,
    message: `Furaha sirta ah ee ardayga ${stuRow.fullName} dib ayaa loo dejiyay.`,
    tempPassword: actor.role === 'Super Admin' || actor.role === 'Administrator' ? tempPassword : undefined,
  });
};

app.post(
  '/api/students/:id/reset-password',
  requireAuth,
  requireRoles(ACCOUNT_ADMIN_ROLES, 'Student Accounts'),
  handleAdminResetPassword
);
app.post(
  '/api/admin/students/:id/reset-password',
  requireAuth,
  requireRoles(ACCOUNT_ADMIN_ROLES, 'Student Accounts'),
  handleAdminResetPassword
);

// PASSWORD CHANGE (Own account for any authenticated user OR Student password reset by Admin)
const handleChangePassword = async (req: AuthenticatedRequest, res: Response) => {
  const actor = req.authUser!;
  const requestedStudentId = req.params.id || req.body?.targetStudentId;
  const { currentPassword, newPassword } = req.body || {};
  const cleanCurrent = typeof currentPassword === 'string' ? currentPassword.trim() : '';
  const cleanNew = typeof newPassword === 'string' ? newPassword.trim() : '';

  if (requestedStudentId) {
    if (actor.role === 'Student' && actor.linkedStudentId !== requestedStudentId) {
      await recordUnauthorizedAccess(
        req,
        'Student Portal',
        `student:${requestedStudentId}/change-password`,
        `Ardayga ${actor.username} ayaa isku dayay inuu beddelo furaha arday kale (${requestedStudentId}).`
      );
      res.status(403).json({
        success: false,
        message: 'Forbidden: Waxaad beddeli kartaa furaha akoonkaaga oo kaliya.',
      });
      return;
    }

    if (actor.role !== 'Student' && !ADMIN_ROLES.includes(actor.role)) {
      await recordUnauthorizedAccess(
        req,
        'Student Portal',
        `student:${requestedStudentId}/change-password`,
        `Doorka ${actor.role} ma beddeli karo furaha ardaygan.`
      );
      res.status(403).json({ success: false, message: 'Forbidden' });
      return;
    }

    const accRow = await db
      .prepare('SELECT * FROM user_accounts WHERE linkedStudentId = ?')
      .get(requestedStudentId) as unknown as DbUserRow | undefined;

    if (!accRow) {
      res.status(404).json({ success: false, message: 'Akoonka ardayga lama helin.' });
      return;
    }

    if (!cleanCurrent || !verifyPassword(cleanCurrent, accRow.passwordHash)) {
      res.status(400).json({ success: false, message: 'Furaha hadda jira ma saxna.' });
      return;
    }
    {
      const policyErr = passwordPolicyError(cleanNew, accRow.username);
      if (policyErr) {
        res.status(400).json({ success: false, message: policyErr });
        return;
      }
      if (cleanNew === cleanCurrent) {
        res.status(400).json({ success: false, message: 'Furaha cusub waa inuu ka duwanaadaa kii hore.' });
        return;
      }
    }
    if (cleanNew === 'machad@123') {
      res.status(400).json({ success: false, message: 'Fadlan dooro fure cusub oo ka duwan furaha bilowga ah.' });
      return;
    }

    const nextTokenVersion = (accRow.tokenVersion || 1) + 1;
    await db.prepare(`
      UPDATE user_accounts
      SET passwordHash = ?, mustChangePassword = 0, tempPasswordEnc = NULL, tokenVersion = ?, updatedAt = datetime('now')
      WHERE id = ?
    `).run(hashPassword(cleanNew), nextTokenVersion, accRow.id);

    await insertAuditLog({
      studentId: requestedStudentId,
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'PASSWORD_CHANGE',
      module: 'Student Portal',
      resource: `student:${requestedStudentId}`,
      status: 'Success',
      details: `Ardayga ${accRow.fullName} (${requestedStudentId}) ayaa si guul leh u beddelay furaha sirta ah ee akoonkiisa.`,
      ipAddress: getClientIp(req),
    });

    const updatedUserRow = await db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(accRow.id) as unknown as DbUserRow;
    const newToken =
      actor.id === updatedUserRow.id
        ? signAuthToken({
            school: schoolClaim(req),
            userId: updatedUserRow.id,
            username: updatedUserRow.username,
            role: updatedUserRow.role,
            linkedStudentId: updatedUserRow.linkedStudentId || undefined,
            tokenVersion: nextTokenVersion,
          })
        : undefined;
    res.json({
      success: true,
      message: 'Furahaaga sirta ah si guul leh ayaa loo beddelay!',
      user: withPlatformFlag(sanitizeUser(updatedUserRow), req.school),
      ...(newToken ? { token: newToken } : {}),
    });
    return;
  }

  // Self password change for ANY authenticated user (Admin, Teacher, Institute, Parent, Student)
  const ownRow = await db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(actor.id) as unknown as DbUserRow | undefined;
  if (!ownRow) {
    res.status(404).json({ success: false, message: 'Akoonkaaga lama helin.' });
    return;
  }
  if (!cleanCurrent || !verifyPassword(cleanCurrent, ownRow.passwordHash)) {
    res.status(400).json({ success: false, message: 'Furaha hadda jira ma saxna.' });
    return;
  }
  {
    const policyErr = passwordPolicyError(cleanNew, ownRow.username);
    if (policyErr) {
      res.status(400).json({ success: false, message: policyErr });
      return;
    }
    if (cleanNew === cleanCurrent) {
      res.status(400).json({ success: false, message: 'Furaha cusub waa inuu ka duwanaadaa kii hore.' });
      return;
    }
  }
  if (ownRow.role === 'Student' && cleanNew === 'machad@123') {
    res.status(400).json({ success: false, message: 'Fadlan dooro fure cusub oo ka duwan furaha bilowga ah.' });
    return;
  }

  const nextTokenVersion = (ownRow.tokenVersion || 1) + 1;
  await db.prepare(`
    UPDATE user_accounts
    SET passwordHash = ?, mustChangePassword = 0, tempPasswordEnc = NULL, tokenVersion = ?, updatedAt = datetime('now')
    WHERE id = ?
  `).run(hashPassword(cleanNew), nextTokenVersion, ownRow.id);

  await insertAuditLog({
    studentId: ownRow.linkedStudentId || undefined,
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: 'PASSWORD_CHANGE',
    module: 'Authentication',
    resource: `user:${ownRow.id}`,
    status: 'Success',
    details: `${actor.fullName} (${actor.role}) ayaa beddelay furaha sirta ah ee akoonkiisa.`,
    ipAddress: getClientIp(req),
  });

  const refreshed = await db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(ownRow.id) as unknown as DbUserRow;
  const freshToken = signAuthToken({
    school: schoolClaim(req),
    userId: refreshed.id,
    username: refreshed.username,
    role: refreshed.role,
    linkedStudentId: refreshed.linkedStudentId || undefined,
    tokenVersion: nextTokenVersion,
  });
  res.json({
    success: true,
    message: 'Furahaaga sirta ah si guul leh ayaa loo beddelay!',
    user: withPlatformFlag(sanitizeUser(refreshed), req.school),
    token: freshToken,
  });
};

app.post('/api/students/:id/change-password', requireAuth, handleChangePassword);
app.post('/api/auth/change-password', requireAuth, handleChangePassword);

// ============================================================
// STUDENT PORTAL READ-ONLY ENDPOINTS & ACTIVITY AUDIT LOGGING
// ============================================================
app.get('/api/student-portal/:id/id-card', requireAuth, blockTeachers('Student Portal'), async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  if (!await assertStudentOrAdminOwnership(req, res, id, 'Student Portal')) return;

  const stuRow = await db
    .prepare('SELECT * FROM students WHERE id = ? AND isDeleted = 0')
    .get(id) as unknown as DbStudentRow | undefined;
  if (!stuRow) {
    res.status(404).json({ error: 'Ardayga lama helin.' });
    return;
  }

  const actor = req.authUser!;
  const classes = await getKv<SchoolClass[]>('classes', []);
  const cls = classes.find((c) => c.id === stuRow.classId);
  const experience = calculateStudentExperience(stuRow.admissionDate);

  if (actor.role === 'Student' || actor.role === 'Parent') {
    await insertAuditLog({
      studentId: id,
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'VIEW_ID_CARD',
      module: 'Student Portal',
      resource: `id-card:${id}`,
      status: 'Success',
      details: `${actor.fullName} (${actor.username}) ayaa eegay Kaarka Aqoonsiga iyo Muddada Joogitaanka (${experience.formattedEnglish}).`,
      ipAddress: getClientIp(req),
    });
  }

  res.json({
    student: sanitizeStudent(stuRow),
    classInfo: cls || null,
    experience,
  });
});

app.get('/api/student-portal/:id/:section', requireAuth, blockTeachers('Student Portal'), async (req: AuthenticatedRequest, res: Response) => {
  const { id, section } = req.params;
  if (!await assertStudentOrAdminOwnership(req, res, id, 'Student Portal')) return;

  const stuRow = await db
    .prepare('SELECT * FROM students WHERE id = ? AND isDeleted = 0')
    .get(id) as unknown as DbStudentRow | undefined;
  if (!stuRow) {
    res.status(404).json({ error: 'Ardayga lama helin.' });
    return;
  }

  const actor = req.authUser!;
  const actionMap: Record<string, AuditLog['action']> = {
    overview: 'VIEW_PROFILE',
    exams: 'VIEW_EXAMS',
    attendance: 'VIEW_ATTENDANCE',
    fees: 'VIEW_FEES',
    announcements: 'VIEW_ANNOUNCEMENTS',
    timetable: 'VIEW',
  };

  const logAction = actionMap[section] || 'VIEW';
  if (actor.role === 'Student' || actor.role === 'Parent') {
    await insertAuditLog({
      studentId: id,
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: logAction,
      module: 'Student Portal',
      resource: `student-portal/${id}/${section}`,
      status: 'Success',
      details: `${actor.fullName} (${actor.username}) ayaa eegay qaybta ${section} ee barta ardayga.`,
      ipAddress: getClientIp(req),
    });
  }

  const exams = await getKv<Examination[]>('exams', []);
  const marks = await getKv<ExamMark[]>('marks', []);
  const attendance = await getKv<AttendanceRecord[]>('attendance', []);
  const invoices = await getKv<StudentInvoice[]>('invoices', []);
  const payments = await getKv<FeePayment[]>('payments', []);
  const announcements = await getKv<Announcement[]>('announcements', []);
  const timetable = await getKv<TimetableSlot[]>('timetable', []);

  if (section === 'exams') {
    const pubIds = new Set(exams.filter((e) => e.status === 'Published').map((e) => e.id));
    res.json({
      exams: exams.filter((e) => e.status === 'Published'),
      marks: marks.filter((m) => m.studentId === id && (ADMIN_ROLES.includes(actor.role) || pubIds.has(m.examId))),
    });
    return;
  }
  if (section === 'attendance') {
    res.json({ attendance: attendance.filter((a) => a.studentId === id) });
    return;
  }
  if (section === 'fees') {
    res.json({
      invoices: invoices.filter((i) => i.studentId === id),
      payments: payments.filter((p) => p.studentId === id),
    });
    return;
  }
  if (section === 'announcements') {
    res.json({
      announcements: announcements.filter(
        (a) => a.targetAudience === 'All' || a.targetAudience === 'Students' || a.targetAudience === 'Parents'
      ),
    });
    return;
  }
  if (section === 'timetable') {
    res.json({ timetable: timetable.filter((t) => t.classId === stuRow.classId) });
    return;
  }

  res.json({
    student: sanitizeStudent(stuRow),
    experience: calculateStudentExperience(stuRow.admissionDate),
  });
});

app.post('/api/student-portal/:id/activity', requireAuth, blockTeachers('Student Portal'), async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  if (!await assertStudentOrAdminOwnership(req, res, id, 'Student Portal')) return;
  const actor = req.authUser!;
  const { action, details, resource } = req.body || {};

  const allowedViewActions = new Set([
    'VIEW',
    'VIEW_PROFILE',
    'VIEW_ID_CARD',
    'VIEW_EXAMS',
    'VIEW_ATTENDANCE',
    'VIEW_FEES',
    'VIEW_ANNOUNCEMENTS',
  ]);
  const safeAction = allowedViewActions.has(action) ? (action as AuditLog['action']) : 'VIEW';

  const log = await insertAuditLog({
    studentId: id,
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: safeAction,
    module: 'Student Portal',
    resource: typeof resource === 'string' ? resource : `student-portal:${id}`,
    status: 'Success',
    details: typeof details === 'string' && details.trim() ? details.trim() : `${actor.fullName} ayaa eegay barta ardayga.`,
    ipAddress: getClientIp(req),
  });

  res.status(201).json(log);
});

// Explicitly reject unauthorized Student/Parent mutations on academic/admin endpoints
const rejectStudentMutations = (moduleName: string) => async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const user = req.authUser;
  if (user && (user.role === 'Student' || user.role === 'Parent')) {
    await recordUnauthorizedAccess(
      req,
      moduleName,
      req.originalUrl,
      `${user.role} (${user.username}) ayaa isku dayay wax-ka-beddel aan la oggolayn (${req.method} ${req.originalUrl}).`
    );
    res.status(403).json({
      error: 'Forbidden: Portal-ka ardaygu waa View-Only. Wax-ka-beddel laguma samayn karo.',
    });
    return;
  }
  next();
};

app.all('/api/marks*', requireAuth, rejectStudentMutations('Examinations'), async (_req, res) => {
  res.status(405).json({ error: 'Use /api/state/marks with staff privileges.' });
});

// Explicitly protect /api/attendance/staff* before general /api/attendance* handler
app.all(
  '/api/attendance/staff*',
  requireAuth,
  requireRoles(STAFF_ATTENDANCE_ROLES, 'Staff Attendance'),
  async (_req, res) => {
    res.status(404).json({ error: 'Use /api/staff-attendance endpoints.' });
  }
);

app.all('/api/attendance*', requireAuth, rejectStudentMutations('Attendance'), async (_req, res) => {
  res.status(405).json({ error: 'Use /api/state/attendance with staff privileges.' });
});
app.all('/api/fees*', requireAuth, rejectStudentMutations('Fees & Invoices'), async (_req, res) => {
  res.status(405).json({ error: 'Use /api/state/invoices or /api/state/payments with staff privileges.' });
});

// ============================================================
// AUDIT LOG ENDPOINTS (ADMIN READ-ONLY, IMMUTABLE)
// ============================================================
app.get(
  '/api/audit-logs',
  requireAuth,
  requireRoles(ADMIN_ROLES, 'Audit Logs'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { studentId, action, module, status, dateFrom, dateTo, search, filter } = req.query;
    let logs = await db
      .prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC, id DESC LIMIT 1000')
      .all() as unknown as AuditLog[];

    if (filter === 'students') {
      logs = logs.filter((l) => l.role === 'Student' || l.module === 'Student Portal' || Boolean(l.studentId));
    } else if (filter === 'staff') {
      logs = logs.filter((l) => l.role !== 'Student' && l.module !== 'Student Portal');
    }

    if (typeof studentId === 'string' && studentId.trim() && studentId !== 'all') {
      logs = logs.filter((l) => l.studentId === studentId.trim() || l.user.includes(studentId.trim()));
    }
    if (typeof action === 'string' && action.trim() && action !== 'all') {
      logs = logs.filter((l) => l.action === action.trim());
    }
    if (typeof module === 'string' && module.trim() && module !== 'all') {
      logs = logs.filter((l) => l.module === module.trim());
    }
    if (typeof status === 'string' && status.trim() && status !== 'all') {
      logs = logs.filter((l) => (l.status || 'Success') === status.trim());
    }
    if (typeof dateFrom === 'string' && dateFrom.trim()) {
      logs = logs.filter((l) => l.timestamp.substring(0, 10) >= dateFrom.trim());
    }
    if (typeof dateTo === 'string' && dateTo.trim()) {
      logs = logs.filter((l) => l.timestamp.substring(0, 10) <= dateTo.trim());
    }
    if (typeof search === 'string' && search.trim()) {
      const q = search.trim().toLowerCase();
      logs = logs.filter(
        (l) =>
          l.user.toLowerCase().includes(q) ||
          (l.username || '').toLowerCase().includes(q) ||
          (l.studentId || '').toLowerCase().includes(q) ||
          l.details.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q) ||
          l.module.toLowerCase().includes(q)
      );
    }

    res.json(logs);
  }
);

app.all('/api/audit-logs*', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  await recordUnauthorizedAccess(
    req,
    'Audit Logs',
    req.originalUrl,
    `Isku day wax-ka-beddel ama tirtirid ah oo lagu sameeyay Audit Logs (${req.method}).`
  );
  res.status(403).json({
    error: 'Forbidden: Audit logs lama beddeli karo lamana tirtiri karo.',
  });
});

// ============================================================
// USER ACCOUNTS, RBAC PERMISSIONS & LOGIN ACTIVITY (STRICT ADMIN / SUPER ADMIN)
// ============================================================
app.get(
  '/api/users',
  requireAuth,
  requireRoles(ACCOUNT_ADMIN_ROLES, 'Accounts & RBAC'),
  async (req: AuthenticatedRequest, res: Response) => {
    const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    let rows = await db
      .prepare("SELECT * FROM user_accounts WHERE status != 'Deleted' ORDER BY role ASC, id ASC")
      .all() as unknown as DbUserRow[];

    if (roleFilter && roleFilter !== 'all') {
      rows = rows.filter((r) => r.role === roleFilter);
    }
    if (statusFilter && statusFilter !== 'all') {
      rows = rows.filter((r) => r.status === statusFilter);
    }
    if (search) {
      rows = rows.filter(
        (r) =>
          r.username.toLowerCase().includes(search) ||
          r.fullName.toLowerCase().includes(search) ||
          r.email.toLowerCase().includes(search) ||
          r.role.toLowerCase().includes(search)
      );
    }

    res.json(rows.map(sanitizeUser));
  }
);

app.post(
  '/api/users',
  requireAuth,
  requireRoles(ACCOUNT_ADMIN_ROLES, 'Accounts & RBAC'),
  async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const body = req.body || {};
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const role = body.role as UserRole;
    const password = typeof body.password === 'string' ? body.password.trim() : '';

    if (!username || !fullName || !role || !password) {
      res.status(400).json({ error: 'Username, fullName, role, and password are required.' });
      return;
    }
    if (!ALL_USER_ROLES.includes(role)) {
      res.status(400).json({ error: `Door aan la aqoon: ${role}` });
      return;
    }
    {
      const policyErr = passwordPolicyError(String(password), String(username));
      if (policyErr) {
        res.status(400).json({ error: policyErr });
        return;
      }
    }

    // Only Super Admin can create Super Admin accounts or assign custom per-user permissions
    if (role === 'Super Admin' && actor.role !== 'Super Admin') {
      await recordUnauthorizedAccess(req, 'Accounts & RBAC', 'POST /api/users', `${actor.username} (${actor.role}) tried creating a Super Admin user.`);
      res.status(403).json({ error: 'Forbidden: Super Admin oo kaliya ayaa abuuri kara akoon Super Admin ah.' });
      return;
    }
    if (body.permissions !== undefined && actor.role !== 'Super Admin') {
      await recordUnauthorizedAccess(req, 'Accounts & RBAC', 'POST /api/users', `${actor.username} (${actor.role}) tried assigning custom permissions.`);
      res.status(403).json({ error: 'Forbidden: Super Admin oo kaliya ayaa qoondayn kara rukhsado gaar ah.' });
      return;
    }

    const exists = await db
      .prepare('SELECT 1 FROM user_accounts WHERE lower(username) = ?')
      .get(username.toLowerCase());
    if (exists) {
      res.status(409).json({ error: 'Username-kan horay ayaa loo diiwaangeliyay.' });
      return;
    }

    const linkedIds = Array.isArray(body.linkedStudentIds)
      ? body.linkedStudentIds.map(String).filter(Boolean)
      : body.linkedStudentId
      ? [String(body.linkedStudentId)]
      : null;

    const validStatus: UserAccount['status'] = ['Active', 'Deactivated', 'Suspended', 'Withdrawn'].includes(body.status)
      ? body.status
      : 'Active';

    const newId = `USR-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
    await db.prepare(`
      INSERT INTO user_accounts (
        id, username, email, passwordHash, fullName, role, photoUrl,
        linkedTeacherId, linkedStaffId, linkedStudentId, linkedStudentIds,
        permissions, mustChangePassword, tokenVersion, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      newId,
      username,
      body.email?.trim() || `${username}@${accountEmailDomain()}`,
      hashPassword(password),
      fullName,
      role,
      (await externalizeImages(body.photoUrl)) || null,
      body.linkedTeacherId || null,
      body.linkedStaffId || null,
      body.linkedStudentId || (linkedIds && linkedIds[0]) || null,
      linkedIds ? JSON.stringify(linkedIds) : null,
      Array.isArray(body.permissions) ? JSON.stringify(body.permissions) : null,
      role === 'Student' ? 1 : 0,
      validStatus
    );

    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'CREATE',
      module: 'Accounts & RBAC',
      resource: `user:${newId}`,
      status: 'Success',
      details: `Waxaa la abuuray akoon cusub: ${username} (${role}).`,
      ipAddress: getClientIp(req),
    });

    await db.prepare('UPDATE user_accounts SET tempPasswordEnc = ? WHERE id = ?').run(sealTempPassword(String(password)), newId);
    const created = await db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(newId) as unknown as DbUserRow;
    res.status(201).json(sanitizeUser(created));
  }
);

const handleUpdateUserAccount = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const actor = req.authUser!;
  const existing = await db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(id) as unknown as DbUserRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Akoonka lama helin.' });
    return;
  }

  const body = req.body || {};
  const nextRole = (body.role || existing.role) as UserRole;
  if (!ALL_USER_ROLES.includes(nextRole)) {
    res.status(400).json({ error: `Door aan sax ahayn: ${nextRole}` });
    return;
  }

  // Enforce Super Admin exclusivity
  if ((existing.role === 'Super Admin' || nextRole === 'Super Admin') && actor.role !== 'Super Admin') {
    await recordUnauthorizedAccess(
      req,
      'Accounts & RBAC',
      `user:${id}`,
      `${actor.username} (${actor.role}) tried modifying or promoting to Super Admin (${existing.username}).`
    );
    res.status(403).json({
      error: 'Forbidden: Super Admin oo kaliya ayaa wax ka beddeli kara ama magacaabi kara Super Admin.',
    });
    return;
  }

  if (body.permissions !== undefined && actor.role !== 'Super Admin') {
    await recordUnauthorizedAccess(req, 'Accounts & RBAC', `user:${id}`, `${actor.username} (${actor.role}) tried changing permissions.`);
    res.status(403).json({ error: 'Forbidden: Super Admin oo kaliya ayaa wax ka beddeli kara rukhsadaha gaarka ah.' });
    return;
  }

  const nextUsername = typeof body.username === 'string' && body.username.trim() ? body.username.trim() : existing.username;
  if (nextUsername.toLowerCase() !== existing.username.toLowerCase()) {
    const dup = await db
      .prepare('SELECT 1 FROM user_accounts WHERE lower(username) = ? AND id != ?')
      .get(nextUsername.toLowerCase(), id);
    if (dup) {
      res.status(409).json({ error: 'Username-kan horay ayaa loo isticmaalay.' });
      return;
    }
  }

  const passwordChanged = typeof body.password === 'string' && body.password.trim().length >= 4;
  const nextHash = passwordChanged ? hashPassword(body.password.trim()) : existing.passwordHash;
  const nextStatus: UserAccount['status'] =
    body.status && ['Active', 'Deactivated', 'Suspended', 'Withdrawn'].includes(body.status)
      ? body.status
      : existing.status;

  if (actor.id === id && nextStatus !== 'Active') {
    res.status(400).json({ error: 'Ma joojin kartid akoonka aad hadda ku jirto!' });
    return;
  }

  const nextLinkedIds =
    body.linkedStudentIds !== undefined
      ? Array.isArray(body.linkedStudentIds)
        ? JSON.stringify(body.linkedStudentIds)
        : null
      : existing.linkedStudentIds;

  const nextLinkedStudentId =
    body.linkedStudentId !== undefined
      ? body.linkedStudentId || null
      : Array.isArray(body.linkedStudentIds) && body.linkedStudentIds.length > 0
      ? String(body.linkedStudentIds[0])
      : existing.linkedStudentId;

  const nextPermissions =
    body.permissions !== undefined
      ? Array.isArray(body.permissions)
        ? JSON.stringify(body.permissions)
        : null
      : existing.permissions;

  const shouldBumpToken =
    passwordChanged || nextRole !== existing.role || nextStatus !== 'Active';
  const nextTokenVersion = (existing.tokenVersion || 1) + (shouldBumpToken ? 1 : 0);

  await db.prepare(`
    UPDATE user_accounts SET
      username = ?,
      email = ?,
      passwordHash = ?,
      fullName = ?,
      role = ?,
      linkedTeacherId = ?,
      linkedStaffId = ?,
      linkedStudentId = ?,
      linkedStudentIds = ?,
      permissions = ?,
      tokenVersion = ?,
      status = ?,
      updatedAt = datetime('now')
    WHERE id = ?
  `).run(
    nextUsername,
    body.email?.trim() || existing.email,
    nextHash,
    body.fullName?.trim() || existing.fullName,
    nextRole,
    body.linkedTeacherId !== undefined ? body.linkedTeacherId || null : existing.linkedTeacherId,
    body.linkedStaffId !== undefined ? body.linkedStaffId || null : existing.linkedStaffId,
    nextLinkedStudentId,
    nextLinkedIds,
    nextPermissions,
    nextTokenVersion,
    nextStatus,
    id
  );
  if (passwordChanged) {
    await db.prepare('UPDATE user_accounts SET tempPasswordEnc = ? WHERE id = ?').run(sealTempPassword(body.password.trim()), id);
  }

  await insertAuditLog({
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: 'UPDATE',
    module: 'Accounts & RBAC',
    resource: `user:${id}`,
    status: 'Success',
    details: `Waxaa la cusboonaysiiyay akoonka ${nextUsername} (${nextRole} · ${nextStatus}).`,
    ipAddress: getClientIp(req),
  });

  const updated = await db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(id) as unknown as DbUserRow;
  res.json(sanitizeUser(updated));
};

app.put('/api/users/:id', requireAuth, requireRoles(ACCOUNT_ADMIN_ROLES, 'Accounts & RBAC'), handleUpdateUserAccount);
app.patch('/api/users/:id', requireAuth, requireRoles(ACCOUNT_ADMIN_ROLES, 'Accounts & RBAC'), handleUpdateUserAccount);

app.patch(
  '/api/users/:id/status',
  requireAuth,
  requireRoles(ACCOUNT_ADMIN_ROLES, 'Accounts & RBAC'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const actor = req.authUser!;
    const target = await db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(id) as unknown as DbUserRow | undefined;
    if (!target) {
      res.status(404).json({ error: 'Akoonka lama helin.' });
      return;
    }
    if (actor.id === id) {
      res.status(400).json({ error: 'Ma damin kartid ama ma hakin kartid akoonkaaga aad ku jirto.' });
      return;
    }
    if (target.role === 'Super Admin' && actor.role !== 'Super Admin') {
      await recordUnauthorizedAccess(req, 'Accounts & RBAC', `user:${id}/status`, `${actor.username} tried changing Super Admin status.`);
      res.status(403).json({ error: 'Forbidden: Super Admin oo kaliya ayaa beddeli kara xaaladda Super Admin.' });
      return;
    }
    const nextStatus = req.body?.status;
    if (!['Active', 'Deactivated', 'Suspended'].includes(nextStatus)) {
      res.status(400).json({ error: 'Xaalad aan sax ahayn (Active, Deactivated, Suspended).' });
      return;
    }
    const nextTokenVersion = (target.tokenVersion || 1) + (nextStatus !== 'Active' ? 1 : 0);
    await db.prepare(`
      UPDATE user_accounts
      SET status = ?, tokenVersion = ?, updatedAt = datetime('now')
      WHERE id = ?
    `).run(nextStatus, nextTokenVersion, id);

    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'UPDATE',
      module: 'Accounts & RBAC',
      resource: `user:${id}/status`,
      status: 'Success',
      details: `Xaaladda akoonka ${target.username} (${target.role}) waxaa laga dhigay: ${nextStatus}.`,
      ipAddress: getClientIp(req),
    });

    const updated = await db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(id) as unknown as DbUserRow;
    res.json(sanitizeUser(updated));
  }
);

function makeStrongTempPassword(username: string): string {
  for (let i = 0; i < 20; i++) {
    const candidate = generateTempPassword();
    if (!passwordPolicyError(candidate, username)) return candidate;
  }
  return generateTempPassword() + '7';
}

// Super Admin: password-yada ku-meel-gaarka ah ee aan weli la beddelin (kuwa la beddelay lama arki karo)
app.get(
  '/api/users/temp-passwords',
  requireAuth,
  requireRoles(['Super Admin'], 'Accounts & RBAC'),
  async (req: AuthenticatedRequest, res: Response) => {
    const rows = (await db
      .prepare("SELECT id, tempPasswordEnc FROM user_accounts WHERE tempPasswordEnc IS NOT NULL AND status != 'Deleted'")
      .all()) as { id: string; tempPasswordEnc: string }[];
    const result: Record<string, string> = {};
    for (const r of rows) {
      const plain = openTempPassword(r.tempPasswordEnc);
      if (plain) result[r.id] = plain;
    }
    await insertAuditLog({
      username: req.authUser!.username,
      user: `${req.authUser!.fullName} (${req.authUser!.username})`,
      role: req.authUser!.role,
      action: 'VIEW',
      module: 'Accounts & RBAC',
      resource: 'users/temp-passwords',
      status: 'Success',
      details: `${req.authUser!.username} ayaa eegay password-yada ku-meel-gaarka ah (${Object.keys(result).length}).`,
      ipAddress: getClientIp(req),
    });
    res.json(result);
  }
);

// Super Admin: hal mar dib u deji akoonno badan, soo celi password-yada si loo daabaco
app.post(
  '/api/users/bulk-reset',
  requireAuth,
  requireRoles(['Super Admin'], 'Accounts & RBAC'),
  async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids.filter((x: unknown) => typeof x === 'string') : [];
    if (ids.length === 0 || ids.length > 200) {
      res.status(400).json({ error: 'Dooro 1 ilaa 200 akoon.' });
      return;
    }
    const out: { id: string; username: string; fullName: string; role: string; tempPassword: string }[] = [];
    try {
      await db.transaction(async () => {
        for (const id of ids) {
          const t = (await db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(id)) as unknown as DbUserRow | undefined;
          if (!t || t.id === actor.id || t.role === 'Super Admin' || t.status === 'Deleted') continue;
          const pw = makeStrongTempPassword(t.username);
          await db
            .prepare(`
              UPDATE user_accounts
              SET passwordHash = ?, tempPasswordEnc = ?, mustChangePassword = 1,
                  tokenVersion = tokenVersion + 1, updatedAt = datetime('now')
              WHERE id = ?
            `)
            .run(hashPassword(pw), sealTempPassword(pw), id);
          out.push({ id: t.id, username: t.username, fullName: t.fullName, role: t.role, tempPassword: pw });
        }
      });
    } catch {
      res.status(500).json({ error: 'Dib u dejintu way fashilantay, waxba lama beddelin.' });
      return;
    }
    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'PASSWORD_RESET',
      module: 'Accounts & RBAC',
      resource: 'users/bulk-reset',
      status: 'Success',
      details: `${actor.username} ayaa dib u dejiyay ${out.length} akoon (password ku-meel-gaar ah).`,
      ipAddress: getClientIp(req),
    });
    res.json({ success: true, accounts: out });
  }
);

// Super Admin: password-ka ardayda oo dhan ku celi "admin" (sidii hore); ardaygu waa inuu beddelaa marka uu galo
const STUDENT_DEFAULT_PASSWORD = 'admin';
app.post(
  '/api/users/students/default-password',
  requireAuth,
  requireRoles(['Super Admin'], 'Accounts & RBAC'),
  async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!inDefaultSchool()) {
      // Hal password oo la wada yaqaan (admin) looma oggola dugsiyada cusub.
      res.status(400).json({ error: 'Dugsigan arday kasta wuxuu leeyahay password u gaar ah. Isticmaal "Dib u deji password" ee ardayda la doortay.' });
      return;
    }
    if (req.body?.confirm !== true) {
      res.status(400).json({ error: 'Xaqiijin ayaa loo baahan yahay.' });
      return;
    }
    try {
      const row = (await db
        .prepare("SELECT COUNT(*) AS n FROM user_accounts WHERE role = 'Student' AND status <> 'Deleted'")
        .get()) as unknown as { n: number | string } | undefined;
      const count = Number(row?.n || 0);
      await db
        .prepare(`
          UPDATE user_accounts
          SET passwordHash = ?, tempPasswordEnc = ?, mustChangePassword = 1,
              tokenVersion = tokenVersion + 1, updatedAt = datetime('now')
          WHERE role = 'Student' AND status <> 'Deleted'
        `)
        .run(hashPassword(STUDENT_DEFAULT_PASSWORD), sealTempPassword(STUDENT_DEFAULT_PASSWORD));
      await insertAuditLog({
        username: actor.username,
        user: `${actor.fullName} (${actor.username})`,
        role: actor.role,
        action: 'PASSWORD_RESET',
        module: 'Accounts & RBAC',
        resource: 'users/students/default-password',
        status: 'Success',
        details: `${actor.username} ayaa password-ka ${count} arday ku celiyay kan caadiga ah; waa inay beddelaan marka ay galaan.`,
        ipAddress: getClientIp(req),
      });
      res.json({ success: true, count, password: STUDENT_DEFAULT_PASSWORD });
    } catch {
      res.status(500).json({ error: 'Dib u dejintu way fashilantay, waxba lama beddelin.' });
    }
  }
);

app.post(
  '/api/users/:id/reset-password',
  requireAuth,
  requireRoles(ACCOUNT_ADMIN_ROLES, 'Accounts & RBAC'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const actor = req.authUser!;
    const target = await db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(id) as unknown as DbUserRow | undefined;
    if (!target) {
      res.status(404).json({ error: 'Akoonka lama helin.' });
      return;
    }
    if (target.role === 'Super Admin' && actor.role !== 'Super Admin') {
      await recordUnauthorizedAccess(req, 'Accounts & RBAC', `user:${id}/reset-password`, `${actor.username} tried resetting Super Admin password.`);
      res.status(403).json({ error: 'Forbidden: Super Admin oo kaliya ayaa dib u dejin kara furaha Super Admin.' });
      return;
    }
    let rawNewPass = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';
    if (!rawNewPass && req.body?.generate === true) {
      rawNewPass = makeStrongTempPassword(target.username);
    }
    {
      const policyErr = passwordPolicyError(rawNewPass, target.username);
      if (policyErr) {
        res.status(400).json({ error: policyErr });
        return;
      }
    }
    const forceChange = req.body?.mustChangePassword !== undefined ? (req.body.mustChangePassword ? 1 : 0) : target.role === 'Student' ? 1 : 0;
    const nextTokenVersion = (target.tokenVersion || 1) + 1;

    await db.prepare(`
      UPDATE user_accounts
      SET passwordHash = ?, mustChangePassword = ?, tokenVersion = ?, updatedAt = datetime('now')
      WHERE id = ?
    `).run(hashPassword(rawNewPass), forceChange, nextTokenVersion, id);
    await db.prepare('UPDATE user_accounts SET tempPasswordEnc = ? WHERE id = ?').run(sealTempPassword(rawNewPass), id);

    await insertAuditLog({
      studentId: target.linkedStudentId || undefined,
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'PASSWORD_RESET',
      module: 'Accounts & RBAC',
      resource: `user:${id}/reset-password`,
      status: 'Success',
      details: `${actor.username} ayaa dib u dejiyay furaha sirta ah ee akoonka ${target.username} (${target.role}).`,
      ipAddress: getClientIp(req),
    });

    const updated = await db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(id) as unknown as DbUserRow;
    res.json({ success: true, user: sanitizeUser(updated), tempPassword: rawNewPass });
  }
);

app.delete(
  '/api/users/:id',
  requireAuth,
  requireRoles(ACCOUNT_ADMIN_ROLES, 'Accounts & RBAC'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const actor = req.authUser!;
    if (actor.id === id) {
      res.status(400).json({ error: 'Ma tirtiri kartid akoonka aad hadda ku jirto!' });
      return;
    }
    const target = await db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(id) as unknown as DbUserRow | undefined;
    if (!target) {
      res.status(404).json({ error: 'Akoonka lama helin.' });
      return;
    }
    if (target.role === 'Super Admin' && actor.role !== 'Super Admin') {
      await recordUnauthorizedAccess(req, 'Accounts & RBAC', `DELETE user:${id}`, `${actor.username} tried deleting Super Admin ${target.username}.`);
      res.status(403).json({ error: 'Forbidden: Super Admin oo kaliya ayaa tirtiri kara akoon Super Admin ah.' });
      return;
    }
    await db.prepare('DELETE FROM user_accounts WHERE id = ?').run(id);

    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'DELETE',
      module: 'Accounts & RBAC',
      resource: `user:${id}`,
      status: 'Success',
      details: `Waxaa la tirtiray akoonka: ${target.username} (${target.role}).`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  }
);

app.get(
  '/api/rbac/permissions',
  requireAuth,
  requireRoles(['Super Admin', 'Administrator', 'Institute'], 'Accounts & RBAC'),
  async (_req: AuthenticatedRequest, res: Response) => {
    res.json(await getKv<RbacPermissionPolicy[]>('rbacPolicies', DEFAULT_RBAC_POLICIES));
  }
);

app.put(
  '/api/rbac/permissions',
  requireAuth,
  requireRoles(['Super Admin'], 'Accounts & RBAC'),
  async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const policies = Array.isArray(req.body?.policies) ? (req.body.policies as RbacPermissionPolicy[]) : null;
    if (!policies || policies.length === 0) {
      res.status(400).json({ error: 'Fadlan soo dir liis sax ah oo RBAC policies ah.' });
      return;
    }
    const superAdminDefault = DEFAULT_RBAC_POLICIES.find((p) => p.role === 'Super Admin')!;
    const sanitized: RbacPermissionPolicy[] = policies
      .filter((p) => ALL_USER_ROLES.includes(p.role))
      .map((p) =>
        p.role === 'Super Admin'
          ? {
              ...superAdminDefault,
              description: p.description || superAdminDefault.description,
            }
          : {
              role: p.role,
              modules: Array.isArray(p.modules) ? p.modules.map(String) : [],
              actions: Array.isArray(p.actions) ? (p.actions as RbacPermissionPolicy['actions']) : ['read'],
              description: typeof p.description === 'string' ? p.description : '',
            }
      );

    for (const defP of DEFAULT_RBAC_POLICIES) {
      if (!sanitized.some((p) => p.role === defP.role)) {
        sanitized.push(defP);
      }
    }

    await setKv('rbacPolicies', sanitized);
    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'UPDATE',
      module: 'Accounts & RBAC',
      resource: 'rbac/permissions',
      status: 'Success',
      details: `Super Admin (${actor.username}) ayaa cusboonaysiiyay xeerarka rukhsadaha RBAC.`,
      ipAddress: getClientIp(req),
    });
    res.json(sanitized);
  }
);

app.get(
  '/api/auth/login-activity',
  requireAuth,
  requireRoles(ACCOUNT_ADMIN_ROLES, 'Authentication'),
  async (req: AuthenticatedRequest, res: Response) => {
    const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    let logs = await db
      .prepare(
        `SELECT * FROM audit_logs
         WHERE action IN ('LOGIN', 'LOGIN_FAILED', 'LOGOUT', 'PASSWORD_CHANGE', 'PASSWORD_RESET')
         ORDER BY timestamp DESC, id DESC
         LIMIT 500`
      )
      .all() as unknown as AuditLog[];

    if (roleFilter && roleFilter !== 'all') {
      logs = logs.filter((l) => l.role === roleFilter);
    }
    if (statusFilter && statusFilter !== 'all') {
      logs = logs.filter((l) => (l.status || 'Success') === statusFilter);
    }
    if (search) {
      logs = logs.filter(
        (l) =>
          (l.username || '').toLowerCase().includes(search) ||
          l.user.toLowerCase().includes(search) ||
          l.details.toLowerCase().includes(search)
      );
    }
    res.json(logs);
  }
);

// ============================================================
// PERSISTENCE STATE ROUTES FOR STAFF MODULES & SUPPORT TICKETS
// ============================================================
const STATE_KEY_WRITE_ROLES: Record<string, UserRole[]> = {
  settings: ['Super Admin', 'Administrator'],
  classes: ['Super Admin', 'Administrator', 'Academic Manager'],
  subjects: ['Super Admin', 'Administrator', 'Academic Manager'],
  teachers: ['Super Admin', 'Administrator', 'HR Manager', 'Academic Manager'],
  attendance: ['Super Admin', 'Administrator', 'Academic Manager', 'Receptionist', 'Teacher'],
  exams: ['Super Admin', 'Administrator', 'Academic Manager'],
  marks: ['Super Admin', 'Administrator', 'Academic Manager', 'Teacher'],
  feeStructures: ['Super Admin', 'Administrator', 'Accountant'],
  invoices: ['Super Admin', 'Administrator', 'Accountant', 'Receptionist'],
  payments: ['Super Admin', 'Administrator', 'Accountant', 'Receptionist'],
  incomes: ['Super Admin', 'Administrator', 'Accountant'],
  expenses: ['Super Admin', 'Administrator', 'Accountant'],
  staff: ['Super Admin', 'Administrator', 'HR Manager'],
  leaveRequests: ['Super Admin', 'Administrator', 'HR Manager'],
  payroll: ['Super Admin', 'Administrator', 'Accountant', 'HR Manager'],
  timetable: ['Super Admin', 'Administrator', 'Academic Manager'],
  timetableConfig: ['Super Admin', 'Administrator', 'Academic Manager'],
  classAccess: ['Super Admin', 'Administrator'],
  announcements: ['Super Admin', 'Administrator', 'Academic Manager', 'Accountant', 'HR Manager', 'Receptionist'],
  tickets: ['Super Admin', 'Administrator', 'Academic Manager', 'Accountant', 'HR Manager', 'Receptionist'],
};

app.post('/api/leave-requests', requireAuth, blockTeachers('HR & Payroll'), async (req: AuthenticatedRequest, res: Response) => {
  const actor = req.authUser!;
  if (['Student', 'Parent', 'Institute'].includes(actor.role)) {
    await recordUnauthorizedAccess(req, 'HR & Payroll', 'POST /api/leave-requests', `${actor.username} (${actor.role}) tried requesting leave.`);
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const body = req.body || {};
  const leaveRequests = await getKv<StaffLeaveRequest[]>('leaveRequests', []);
  const personId = actor.linkedTeacherId || actor.linkedStaffId || actor.id;
  const staffName = typeof body.staffName === 'string' && body.staffName.trim() ? body.staffName.trim() : actor.fullName;
  const newReq: StaffLeaveRequest = {
    id: `LVR-${Date.now().toString().slice(-6)}`,
    staffId: personId,
    staffName,
    startDate: String(body.startDate || new Date().toISOString().substring(0, 10)),
    endDate: String(body.endDate || new Date().toISOString().substring(0, 10)),
    daysCount: Number(body.daysCount ?? body.days) || 1,
    reason: String(body.reason || ''),
    status: 'Pending',
    requestDate: new Date().toISOString().substring(0, 10),
  };
  await setKv('leaveRequests', [newReq, ...leaveRequests]);
  await insertAuditLog({
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: 'CREATE',
    module: 'HR & Payroll',
    resource: `leave:${newReq.id}`,
    status: 'Success',
    details: `${staffName} (${actor.role}) ayaa codsaday fasax (${newReq.daysCount} maalmood).`,
    ipAddress: getClientIp(req),
  });
  res.status(201).json(newReq);
});

// ---------------------------------------------------------------------------
// WhatsApp (Meta WhatsApp Cloud API): fariin degdeg ah oo loo diro macallimiinta.
// Env: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, ikhtiyaari WHATSAPP_TEMPLATE_NAME,
// WHATSAPP_TEMPLATE_LANG (default 'en'), WHATSAPP_API_VERSION (default 'v23.0').
// Template la oggolaaday ayaa loo baahan yahay haddii macallinku 24 saac gudahood
// aanu u soo qorin lambarka machadka (xeerka Meta).
// ---------------------------------------------------------------------------
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN || '';
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
const WHATSAPP_TEMPLATE_NAME = process.env.WHATSAPP_TEMPLATE_NAME || '';
const WHATSAPP_TEMPLATE_LANG = process.env.WHATSAPP_TEMPLATE_LANG || 'en';
const WHATSAPP_API_VERSION = process.env.WHATSAPP_API_VERSION || 'v23.0';
const whatsappConfigured = Boolean(WHATSAPP_TOKEN && WHATSAPP_PHONE_NUMBER_ID);

/** Lambarka Soomaaliya u beddel qaabka caalamiga ah (252XXXXXXXXX). */
function toWhatsAppNumber(raw: string): string {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('252')) return d;
  if (d.startsWith('0')) d = d.slice(1);
  return d.length >= 7 && d.length <= 10 ? `252${d}` : d;
}

app.get(
  '/api/whatsapp/status',
  requireAuth,
  requireRoles(ACCOUNT_ADMIN_ROLES, 'Messaging'),
  (_req: AuthenticatedRequest, res: Response) => {
    res.json({ configured: whatsappConfigured && inDefaultSchool(), templateMode: Boolean(WHATSAPP_TEMPLATE_NAME) });
  }
);

app.post(
  '/api/whatsapp/send',
  requireAuth,
  requireRoles(ACCOUNT_ADMIN_ROLES, 'Messaging'),
  async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const teacherIds: string[] = Array.isArray(req.body?.teacherIds)
      ? req.body.teacherIds.filter((x: unknown) => typeof x === 'string')
      : [];
    if (!message || message.length > 1000) {
      res.status(400).json({ error: 'Qor fariinta (ugu badnaan 1000 xaraf).' });
      return;
    }
    if (teacherIds.length === 0) {
      res.status(400).json({ error: 'Dooro ugu yaraan hal macallin.' });
      return;
    }
    // Lambarka WhatsApp waxaa iska leh machadka asalka ah; dugsi kale kuma diri karo.
    if (!whatsappConfigured || !inDefaultSchool()) {
      res.status(400).json({ error: 'WhatsApp API lama dejin.', code: 'not_configured' });
      return;
    }
    const teachers = await getKv<Teacher[]>('teachers', []);
    const targets = teachers.filter((t) => teacherIds.includes(t.id));
    const results: { id: string; name: string; phone: string; ok: boolean; error?: string }[] = [];
    const url = `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`;
    for (const t of targets) {
      const to = toWhatsAppNumber(t.phone);
      if (!to) {
        results.push({ id: t.id, name: t.fullName, phone: t.phone, ok: false, error: 'Taleefan ma laha' });
        continue;
      }
      const payload = WHATSAPP_TEMPLATE_NAME
        ? {
            messaging_product: 'whatsapp',
            to,
            type: 'template',
            template: {
              name: WHATSAPP_TEMPLATE_NAME,
              language: { code: WHATSAPP_TEMPLATE_LANG },
              components: [{ type: 'body', parameters: [{ type: 'text', text: message }] }],
            },
          }
        : { messaging_product: 'whatsapp', to, type: 'text', text: { body: message } };
      try {
        const r = await fetch(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const body = (await r.json().catch(() => ({}))) as { error?: { message?: string } };
        results.push({ id: t.id, name: t.fullName, phone: to, ok: r.ok, error: r.ok ? undefined : body?.error?.message || `HTTP ${r.status}` });
      } catch (err) {
        results.push({ id: t.id, name: t.fullName, phone: to, ok: false, error: (err as Error).message });
      }
    }
    const sent = results.filter((r) => r.ok).length;
    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'CREATE',
      module: 'Messaging',
      resource: 'whatsapp/send',
      status: sent === results.length ? 'Success' : 'Failure',
      details: `WhatsApp: ${sent}/${results.length} macallin ayaa fariinta loo diray. "${message.slice(0, 80)}"`,
      ipAddress: getClientIp(req),
    });
    res.json({ sent, total: results.length, results });
  }
);

const TEACHER_FIELD_LABELS: Record<string, string> = {
  fullName: 'Magaca',
  arabicName: 'Magaca Carabiga',
  gender: 'Jinsiga',
  phone: 'Taleefanka',
  email: 'Email',
  photoUrl: 'Sawirka',
  specialization: 'Takhasuska',
  qualification: 'Shahaadada',
  joiningDate: 'Taariikhda shaqo-galka',
  status: 'Xaaladda',
  monthlySalary: 'Mushaharka',
  weeklyHours: 'Saacadaha toddobaadka',
};

/** Isbarbardhig liiska macallimiinta: kuwa la daray, la tirtiray iyo wax laga beddelay. */
function describeTeacherChanges(
  before: Teacher[],
  after: Teacher[]
): { id: string; action: 'CREATE' | 'UPDATE' | 'DELETE'; details: string }[] {
  const out: { id: string; action: 'CREATE' | 'UPDATE' | 'DELETE'; details: string }[] = [];
  const prev = new Map(before.map((t) => [t.id, t]));
  const next = new Map(after.map((t) => [t.id, t]));
  for (const t of after) {
    const old = prev.get(t.id);
    if (!old) {
      out.push({ id: t.id, action: 'CREATE', details: `Macallin cusub ayaa la daray: ${t.fullName} (${t.id})` });
      continue;
    }
    const parts: string[] = [];
    for (const [key, label] of Object.entries(TEACHER_FIELD_LABELS)) {
      const a = String((old as unknown as Record<string, unknown>)[key] ?? '');
      const b = String((t as unknown as Record<string, unknown>)[key] ?? '');
      if (a === b) continue;
      if (key === 'photoUrl') {
        parts.push('Sawirka waa la beddelay');
        continue;
      }
      parts.push(`${label}: ${a || '—'} → ${b || '—'}`);
    }
    if (parts.length) {
      out.push({ id: t.id, action: 'UPDATE', details: `Macallinka ${t.fullName} (${t.id}): ${parts.join('; ')}` });
    }
  }
  for (const t of before) {
    if (!next.has(t.id)) {
      out.push({ id: t.id, action: 'DELETE', details: `Macallinka ${t.fullName} (${t.id}) waa la tirtiray` });
    }
  }
  return out;
}

app.put(
  '/api/state/:key',
  requireAuth,
  rejectStudentMutations('System Data'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { key } = req.params;
    const actor = req.authUser!;

    const allowedWriteRoles = STATE_KEY_WRITE_ROLES[key];
    if (!allowedWriteRoles) {
      res.status(400).json({ error: 'Invalid state key.' });
      return;
    }

    if (!allowedWriteRoles.includes(actor.role)) {
      await recordUnauthorizedAccess(
        req,
        'System State',
        `/api/state/${key}`,
        `${actor.username} (${actor.role}) attempted unauthorized state update on ${key}.`
      );
      res.status(403).json({
        error: `Forbidden: Doorkaagu (${actor.role}) ma laha oggolaansho uu wax kaga beddelo "${key}".`,
      });
      return;
    }

    // Embedded images (teacher/staff photos, school logo) go to Object Storage.
    let data = await externalizeImages(req.body?.data);
    if (actor.role === 'Teacher' && (key === 'attendance' || key === 'marks')) {
      if (!Array.isArray(data)) {
        res.status(400).json({ error: 'Xogta la soo diray waa khalad.' });
        return;
      }
      const { classIds, subjectIds } = await getTeacherAssignedScope(actor.linkedTeacherId, actor.id);
      const visibleRows = await db
        .prepare('SELECT id, classId FROM students WHERE isDeleted = 0')
        .all() as unknown as { id: string; classId: string }[];
      const visible = new Set(visibleRows.filter((r) => classIds.has(r.classId)).map((r) => r.id));
      // Macallinku wuxuu qori karaa maadooyinkiisa oo keliya (natiijo iyo xaadirin maado).
      const owns = (r: { studentId?: string; subjectId?: string }) =>
        visible.has(String(r.studentId)) && !!r.subjectId && subjectIds.has(String(r.subjectId));
      const incoming = (data as { studentId?: string; subjectId?: string }[]).filter((r) => r && owns(r));
      const existing = await getKv<{ studentId?: string; subjectId?: string }[]>(key, []);
      data = [...existing.filter((r) => !owns(r)), ...incoming];
    }
    const teachersBefore = key === 'teachers' ? await getKv<Teacher[]>('teachers', []) : [];
    await setKv(key, data);
    if (key === 'teachers' && Array.isArray(data)) {
      await syncTeacherUserAccounts(data as Teacher[]);
      // Isbeddel kasta oo macallin ah si toos ah ayaa loogu qoraa Audit Log-ga (Super Admin wuu arkaa)
      for (const line of describeTeacherChanges(teachersBefore, data as Teacher[])) {
        await insertAuditLog({
          username: actor.username,
          user: `${actor.fullName} (${actor.username})`,
          role: actor.role,
          action: line.action,
          module: 'Teachers',
          resource: `teacher:${line.id}`,
          status: 'Success',
          details: line.details,
          ipAddress: getClientIp(req),
        });
      }
    }

    if (req.body?.auditAction && req.body?.auditModule && req.body?.auditDetails) {
      await insertAuditLog({
        username: actor.username,
        user: `${actor.fullName} (${actor.username})`,
        role: actor.role,
        action: req.body.auditAction,
        module: req.body.auditModule,
        resource: `state:${key}`,
        status: 'Success',
        details: req.body.auditDetails,
        ipAddress: getClientIp(req),
      });
    }
    res.json({ ok: true });
  }
);

// ─── Sanad Dugsiyeed: xiridda sanadka, kaydka natiijooyinka iyo dib-u-celin ───────────────────
interface YearArchiveStudent {
  id: string;
  rollNumber: string;
  fullName: string;
  arabicName: string;
  gender: string;
  classId: string;
  section: string;
  shift: string;
  status: string;
}
interface YearArchiveMove {
  studentId: string;
  fromClassId: string;
  fromSection: string;
  fromShift: string;
  toClassId: string;
}
interface YearArchiveIndexEntry {
  year: string;
  newYear: string;
  closedAt: string;
  closedBy: string;
  students: number;
  promoted: number;
  marks: number;
  exams: number;
  /** Imtixaannada natiijadoodu sanadkan ku kaydsan tahay */
  examIds?: string[];
}
interface YearArchive extends Omit<YearArchiveIndexEntry, 'marks' | 'exams'> {
  studentList: YearArchiveStudent[];
  classes: SchoolClass[];
  subjects: Subject[];
  exams: Examination[];
  marks: ExamMark[];
  attendanceSummary: Record<string, { present: number; absent: number; late: number; excused: number }>;
  /** Xaadirinta oo dhan (kaliya marka la eber-gareeyo, si dib-u-celin loo sameeyo) */
  attendance?: AttendanceRecord[];
  attendanceReset: boolean;
  moves: YearArchiveMove[];
  previousSettingsYear: string;
  previousClassYears: Record<string, string>;
}

interface RemovedResultsEntry {
  examId: string;
  examTitle: string;
  academicYear: string;
  prevStatus: string;
  marks: number;
  removedAt: string;
  removedBy: string;
}
const REMOVED_INDEX = 'removedResultsIndex';
const removedKey = (examId: string) => `removedResults:${examId}`;

const YEAR_ARCHIVE_INDEX = 'yearArchiveIndex';
const yearArchiveKey = (year: string) => `yearArchive:${year}`;
const YEAR_ROLES: UserRole[] = ['Super Admin', 'Administrator'];
const YEAR_VIEW_ROLES: UserRole[] = ['Super Admin', 'Administrator', 'Academic Manager'];

/** Tusmada kaydka; kaydadkii hore ee aan `examIds` lahayn hal mar ayaa laga buuxinayaa. */
async function readYearIndex(): Promise<YearArchiveIndexEntry[]> {
  const index = await getKv<YearArchiveIndexEntry[]>(YEAR_ARCHIVE_INDEX, []);
  if (index.every((a) => Array.isArray(a.examIds))) return index;
  const filled: YearArchiveIndexEntry[] = [];
  for (const a of index) {
    if (Array.isArray(a.examIds)) {
      filled.push(a);
      continue;
    }
    const archive = await getKv<YearArchive | null>(yearArchiveKey(a.year), null);
    filled.push({ ...a, examIds: [...new Set((archive?.marks || []).map((m) => m.examId))] });
  }
  await setKv(YEAR_ARCHIVE_INDEX, filled);
  return filled;
}

/** examId -> sanadkii la xiray ee uu ka tirsan yahay (imtixaannada sanadka hadda kuma jiraan). */
async function readExamYears(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const a of await readYearIndex()) for (const id of a.examIds || []) out[id] ||= a.year;
  return out;
}

app.get('/api/year-archives', requireAuth, requireRoles(YEAR_VIEW_ROLES, 'Sanad Dugsiyeed'), async (_req: AuthenticatedRequest, res: Response) => {
  const [index, marks] = await Promise.all([readYearIndex(), getKv<ExamMark[]>('marks', [])]);
  res.json({
    archives: index.map((a) => {
      const ids = new Set(a.examIds || []);
      return { ...a, liveMarks: marks.filter((m) => ids.has(m.examId)).length };
    }),
  });
});

app.get('/api/year-archives/:year', requireAuth, requireRoles(YEAR_VIEW_ROLES, 'Sanad Dugsiyeed'), async (req: AuthenticatedRequest, res: Response) => {
  const archive = await getKv<YearArchive | null>(yearArchiveKey(String(req.params.year)), null);
  if (!archive) {
    res.status(404).json({ error: 'Sanadkan kayd looma hayo.' });
    return;
  }
  const { attendance: _omit, ...rest } = archive;
  res.json({ archive: rest });
});

app.post('/api/academic-year/rollover', requireAuth, requireRoles(YEAR_ROLES, 'Sanad Dugsiyeed'), async (req: AuthenticatedRequest, res: Response) => {
  const actor = req.authUser!;
  const body = req.body || {};
  const closingYear = typeof body.closingYear === 'string' ? body.closingYear.trim() : '';
  const newYear = typeof body.newYear === 'string' ? body.newYear.trim() : '';
  const resetAttendance = body.resetAttendance !== false;
  // Natiijooyinka hadda nidaamka ayay ku sii jiraan ilaa Super Admin-ku ka saaro (default)
  const keepResults = body.keepResults !== false;
  const rawMoves: { studentId?: unknown; toClassId?: unknown }[] = Array.isArray(body.moves) ? body.moves : [];
  if (!closingYear || !newYear || closingYear === newYear) {
    res.status(400).json({ error: 'Qor sanadka la xirayo iyo sanadka cusub (kala duwan).' });
    return;
  }
  const index = await readYearIndex();
  if (index.some((a) => a.year === closingYear) || (await getKv<unknown>(yearArchiveKey(closingYear), null))) {
    res.status(409).json({ error: `Sanadka ${closingYear} horay ayaa loo xiray oo waa kaydsan yahay.` });
    return;
  }

  const [classes, subjects, exams, liveMarks, attendance, settings, removedIndex] = await Promise.all([
    getKv<SchoolClass[]>('classes', []),
    getKv<Subject[]>('subjects', []),
    getKv<Examination[]>('exams', []),
    getKv<ExamMark[]>('marks', []),
    getKv<AttendanceRecord[]>('attendance', []),
    getKv<SchoolSettings>('settings', {} as SchoolSettings),
    getKv<RemovedResultsEntry[]>(REMOVED_INDEX, []),
  ]);
  // Kaydka sanadkan: natiijooyinka aan sanad hore ku kaydsanayn, oo ay ku jiraan kuwii Super Admin-ku nidaamka ka saaray.
  const archivedExams = new Set(index.flatMap((a) => a.examIds || []));
  const marks = liveMarks.filter((m) => !archivedExams.has(m.examId));
  for (const r of removedIndex) {
    if (archivedExams.has(r.examId)) continue;
    const have = new Set(marks.map((m) => m.id));
    marks.push(...(await getKv<ExamMark[]>(removedKey(r.examId), [])).filter((m) => !have.has(m.id)));
  }
  const rows = (await db
    .prepare('SELECT id, rollNumber, fullName, arabicName, gender, classId, section, shift, status FROM students WHERE isDeleted = 0')
    .all()) as unknown as YearArchiveStudent[];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const classById = new Map(classes.map((c) => [c.id, c]));

  const moves: YearArchiveMove[] = [];
  for (const m of rawMoves) {
    const s = byId.get(String(m.studentId || ''));
    const to = classById.get(String(m.toClassId || ''));
    if (!s || !to || s.classId === to.id) continue;
    moves.push({ studentId: s.id, fromClassId: s.classId, fromSection: s.section, fromShift: s.shift, toClassId: to.id });
  }

  const attendanceSummary: YearArchive['attendanceSummary'] = {};
  for (const a of attendance) {
    if (a.subjectId) continue; // xaadirinta maalinta oo keliya ayaa la soo koobayaa
    const cur = (attendanceSummary[a.studentId] ||= { present: 0, absent: 0, late: 0, excused: 0 });
    if (a.status === 'Present') cur.present++;
    else if (a.status === 'Absent') cur.absent++;
    else if (a.status === 'Late') cur.late++;
    else if (a.status === 'Excused') cur.excused++;
  }

  const closedAt = new Date().toISOString().replace('T', ' ').substring(0, 19);
  const entry: YearArchiveIndexEntry = {
    year: closingYear,
    newYear,
    closedAt,
    closedBy: actor.fullName || actor.username,
    students: rows.filter((r) => r.status === 'Active').length,
    promoted: moves.length,
    marks: marks.length,
    exams: new Set(marks.map((m) => m.examId)).size,
    examIds: [...new Set(marks.map((m) => m.examId))],
  };
  const archive: YearArchive = {
    ...entry,
    studentList: rows,
    classes,
    subjects,
    exams,
    marks,
    attendanceSummary,
    attendance: resetAttendance ? attendance : undefined,
    attendanceReset: resetAttendance,
    moves,
    previousSettingsYear: settings.academicYear || '',
    previousClassYears: Object.fromEntries(classes.map((c) => [c.id, c.academicYear || ''])),
  };

  await db.transaction(async () => {
    // 1) Kaydka marka hore
    await setKv(yearArchiveKey(closingYear), archive);
    await setKv(YEAR_ARCHIVE_INDEX, [entry, ...index]);
    // 2) Dalacsiinta ardayda
    for (const mv of moves) {
      const to = classById.get(mv.toClassId)!;
      await db
        .prepare("UPDATE students SET classId = ?, section = ?, shift = ?, updatedAt = datetime('now') WHERE id = ?")
        .run(to.id, to.section || mv.fromSection, to.shift || mv.fromShift || 'Subax', mv.studentId);
    }
    // 3) Fasallada: sanadka cusub; fasallada ardayda loo dalacsiiyay waa la furayaa
    const targetIds = new Set(moves.map((m) => m.toClassId));
    await setKv(
      'classes',
      classes.map((c) => ({ ...c, academicYear: newYear, ...(targetIds.has(c.id) ? { isActive: true } : {}) }))
    );
    // 4) Imtixaannadii sanadka waa la xiray; natiijooyinku eber ayay ka bilaabanayaan
    if (!keepResults) {
      await setKv('exams', exams.map((e) => (e.status === 'Archived' ? e : { ...e, status: 'Archived' as const })));
      await setKv('marks', []);
    }
    if (resetAttendance) await setKv('attendance', []);
    await setKv('settings', { ...settings, academicYear: newYear });
  });

  await insertAuditLog({
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: 'PROMOTION',
    module: 'Sanad Dugsiyeed',
    resource: `year:${closingYear}`,
    status: 'Success',
    details: `Sanadka ${closingYear} waa la xiray (kayd: ${marks.length} buundo, ${entry.exams} imtixaan). ${moves.length} arday ayaa loo dalacsiiyay. Sanadka cusub: ${newYear}.${keepResults ? ' Natiijooyinku nidaamka way ku sii jiraan.' : ''}`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true, archive: entry });
});

/** Dib u celi sanad-xiriddii u dambeysay (buundooyinka cusub ee la galiyay waa la ilaalinayaa). */
app.post('/api/year-archives/:year/undo', requireAuth, requireRoles(['Super Admin'], 'Sanad Dugsiyeed'), async (req: AuthenticatedRequest, res: Response) => {
  const actor = req.authUser!;
  const year = String(req.params.year);
  const index = await readYearIndex();
  if (!index.length || index[0].year !== year) {
    res.status(400).json({ error: 'Kaliya sanad-xiriddii u dambeysay ayaa dib loo celin karaa.' });
    return;
  }
  const archive = await getKv<YearArchive | null>(yearArchiveKey(year), null);
  if (!archive) {
    res.status(404).json({ error: 'Kaydka sanadkan lama helin.' });
    return;
  }
  const [classes, exams, marks, attendance, settings] = await Promise.all([
    getKv<SchoolClass[]>('classes', []),
    getKv<Examination[]>('exams', []),
    getKv<ExamMark[]>('marks', []),
    getKv<AttendanceRecord[]>('attendance', []),
    getKv<SchoolSettings>('settings', {} as SchoolSettings),
  ]);
  const oldExamStatus = new Map(archive.exams.map((e) => [e.id, e.status]));
  await db.transaction(async () => {
    for (const mv of archive.moves) {
      await db
        .prepare("UPDATE students SET classId = ?, section = ?, shift = ?, updatedAt = datetime('now') WHERE id = ? AND classId = ?")
        .run(mv.fromClassId, mv.fromSection, mv.fromShift || 'Subax', mv.studentId, mv.toClassId);
    }
    await setKv('classes', classes.map((c) => ({ ...c, academicYear: archive.previousClassYears[c.id] ?? c.academicYear })));
    await setKv('exams', exams.map((e) => (oldExamStatus.has(e.id) ? { ...e, status: oldExamStatus.get(e.id)! } : e)));
    const markIds = new Set(marks.map((m) => m.id));
    await setKv('marks', [...archive.marks.filter((m) => !markIds.has(m.id)), ...marks]);
    if (archive.attendanceReset && archive.attendance) {
      const attIds = new Set(attendance.map((a) => a.id));
      await setKv('attendance', [...archive.attendance.filter((a) => !attIds.has(a.id)), ...attendance]);
    }
    await setKv('settings', { ...settings, academicYear: archive.previousSettingsYear || settings.academicYear });
    await setKv(YEAR_ARCHIVE_INDEX, index.slice(1));
    await db.prepare('DELETE FROM kv_store WHERE key = ?').run(yearArchiveKey(year));
  });
  await insertAuditLog({
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: 'UPDATE',
    module: 'Sanad Dugsiyeed',
    resource: `year:${year}`,
    status: 'Success',
    details: `Sanad-xiridda ${year} dib ayaa loo celiyay (${archive.moves.length} arday fasalladoodii hore ayay ku noqdeen).`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});


// ─── Natiijooyinka imtixaan: ka saar nidaamka / soo celi (Super Admin) ─────────────────────

app.get('/api/exam-results/removed', requireAuth, requireRoles(YEAR_VIEW_ROLES, 'Sanad Dugsiyeed'), async (_req: AuthenticatedRequest, res: Response) => {
  res.json({ removed: await getKv<RemovedResultsEntry[]>(REMOVED_INDEX, []) });
});

app.post('/api/exam-results/:examId/remove', requireAuth, requireRoles(['Super Admin'], 'Sanad Dugsiyeed'), async (req: AuthenticatedRequest, res: Response) => {
  const actor = req.authUser!;
  const examId = String(req.params.examId);
  const [exams, marks, index] = await Promise.all([
    getKv<Examination[]>('exams', []),
    getKv<ExamMark[]>('marks', []),
    getKv<RemovedResultsEntry[]>(REMOVED_INDEX, []),
  ]);
  const exam = exams.find((e) => e.id === examId);
  if (!exam) {
    res.status(404).json({ error: 'Imtixaankan lama helin.' });
    return;
  }
  const mine = marks.filter((m) => m.examId === examId);
  const entry: RemovedResultsEntry = {
    examId,
    examTitle: exam.title,
    academicYear: exam.academicYear || '',
    prevStatus: exam.status,
    marks: mine.length,
    removedAt: new Date().toISOString().replace('T', ' ').substring(0, 19),
    removedBy: actor.fullName || actor.username,
  };
  await db.transaction(async () => {
    const prev = await getKv<ExamMark[]>(removedKey(examId), []);
    const ids = new Set(mine.map((m) => m.id));
    await setKv(removedKey(examId), [...prev.filter((m) => !ids.has(m.id)), ...mine]);
    await setKv(REMOVED_INDEX, [entry, ...index.filter((x) => x.examId !== examId)]);
    await setKv('marks', marks.filter((m) => m.examId !== examId));
    await setKv('exams', exams.map((e) => (e.id === examId ? { ...e, status: 'Archived' as const } : e)));
  });
  await insertAuditLog({
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: 'UPDATE',
    module: 'Sanad Dugsiyeed',
    resource: `exam:${examId}`,
    status: 'Success',
    details: `Natiijada "${exam.title}" (${mine.length} buundo) nidaamka waa laga saaray (waa la kaydiyay, dib ayaa loo soo celin karaa).`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true, removed: mine.length });
});

app.post('/api/exam-results/:examId/restore', requireAuth, requireRoles(['Super Admin'], 'Sanad Dugsiyeed'), async (req: AuthenticatedRequest, res: Response) => {
  const actor = req.authUser!;
  const examId = String(req.params.examId);
  const [exams, marks, index, saved] = await Promise.all([
    getKv<Examination[]>('exams', []),
    getKv<ExamMark[]>('marks', []),
    getKv<RemovedResultsEntry[]>(REMOVED_INDEX, []),
    getKv<ExamMark[]>(removedKey(examId), []),
  ]);
  const entry = index.find((x) => x.examId === examId);
  if (!entry) {
    res.status(404).json({ error: 'Natiijadan kayd looma hayo.' });
    return;
  }
  await db.transaction(async () => {
    const ids = new Set(marks.map((m) => m.id));
    await setKv('marks', [...marks, ...saved.filter((m) => !ids.has(m.id))]);
    await setKv(
      'exams',
      exams.map((e) => (e.id === examId ? { ...e, status: (entry.prevStatus as Examination['status']) || 'Published' } : e))
    );
    await setKv(REMOVED_INDEX, index.filter((x) => x.examId !== examId));
    await db.prepare('DELETE FROM kv_store WHERE key = ?').run(removedKey(examId));
  });
  await insertAuditLog({
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: 'UPDATE',
    module: 'Sanad Dugsiyeed',
    resource: `exam:${examId}`,
    status: 'Success',
    details: `Natiijada "${entry.examTitle}" (${saved.length} buundo) nidaamka dib ayaa loogu soo celiyay.`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true, restored: saved.length });
});


/** Natiijada sanad la xiray dib ugu soo celi nidaamka (dalacsiinta ardayda lama taabanayo). */
app.post('/api/year-archives/:year/restore-results', requireAuth, requireRoles(['Super Admin'], 'Sanad Dugsiyeed'), async (req: AuthenticatedRequest, res: Response) => {
  const actor = req.authUser!;
  const year = String(req.params.year);
  const archive = await getKv<YearArchive | null>(yearArchiveKey(year), null);
  if (!archive) {
    res.status(404).json({ error: 'Kaydka sanadkan lama helin.' });
    return;
  }
  const [exams, marks, removedIndex] = await Promise.all([
    getKv<Examination[]>('exams', []),
    getKv<ExamMark[]>('marks', []),
    getKv<RemovedResultsEntry[]>(REMOVED_INDEX, []),
  ]);
  const examIds = new Set(archive.marks.map((m) => m.examId));
  const removedHere = removedIndex.filter((r) => examIds.has(r.examId));
  const markKey = (m: ExamMark) => `${m.examId}|${m.studentId}|${m.subjectId}`;
  const next = new Map<string, ExamMark>();
  // Mudnaanta: buundada nidaamka hadda ku jirta > tii la saaray > tii kaydka
  for (const m of archive.marks) next.set(markKey(m), m);
  for (const r of removedHere) for (const m of await getKv<ExamMark[]>(removedKey(r.examId), [])) next.set(markKey(m), m);
  for (const m of marks) next.delete(markKey(m));
  const added = [...next.values()];
  const oldExam = new Map(archive.exams.map((e) => [e.id, e] as const));
  const removedStatus = new Map(removedHere.map((r) => [r.examId, r.prevStatus as Examination['status']] as const));
  const have = new Set(exams.map((e) => e.id));

  await db.transaction(async () => {
    await setKv('marks', [...marks, ...added]);
    await setKv('exams', [
      ...exams.map((e) => {
        if (!examIds.has(e.id) || e.status !== 'Archived') return e;
        const before = removedStatus.get(e.id) || oldExam.get(e.id)?.status;
        return { ...e, status: before && before !== 'Archived' ? before : ('Published' as const) };
      }),
      ...archive.exams.filter((e) => examIds.has(e.id) && !have.has(e.id)),
    ]);
    if (removedHere.length) {
      await setKv(REMOVED_INDEX, removedIndex.filter((r) => !examIds.has(r.examId)));
      for (const r of removedHere) await db.prepare('DELETE FROM kv_store WHERE key = ?').run(removedKey(r.examId));
    }
  });
  await insertAuditLog({
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: 'UPDATE',
    module: 'Sanad Dugsiyeed',
    resource: `year:${year}`,
    status: 'Success',
    details: `Natiijada sanadka ${year} (${added.length} buundo) nidaamka dib ayaa loogu soo celiyay. Dalacsiinta ardayda lama taaban.`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true, restored: added.length });
});

// ─── Natiijooyinka qof kasta: sanadka hadda + sanadihii hore, xitaa ardaydii dugsiga ka tagtay ──────
interface ResultPeriod {
  year: string;
  current: boolean;
  classes: SchoolClass[];
  subjects: Subject[];
  exams: Examination[];
  marks: ExamMark[];
  studentClass: Map<string, string>;
  names: Map<string, { fullName: string; arabicName: string }>;
  moves: Map<string, string>;
  attendance: YearArchive['attendanceSummary'];
}

async function readResultPeriods(): Promise<ResultPeriod[]> {
  const index = await readYearIndex();
  const [classes, subjects, exams, live, settings, removedIndex] = await Promise.all([
    getKv<SchoolClass[]>('classes', []),
    getKv<Subject[]>('subjects', []),
    getKv<Examination[]>('exams', []),
    getKv<ExamMark[]>('marks', []),
    getKv<SchoolSettings>('settings', {} as SchoolSettings),
    getKv<RemovedResultsEntry[]>(REMOVED_INDEX, []),
  ]);
  const archivedExams = new Set(index.flatMap((a) => a.examIds || []));
  const marks = live.filter((m) => !archivedExams.has(m.examId));
  for (const r of removedIndex) {
    if (!archivedExams.has(r.examId)) marks.push(...(await getKv<ExamMark[]>(removedKey(r.examId), [])));
  }
  const periods: ResultPeriod[] = [
    {
      year: settings.academicYear || 'Hadda',
      current: true,
      classes,
      subjects,
      exams,
      marks,
      studentClass: new Map(),
      names: new Map(),
      moves: new Map(),
      attendance: {},
    },
  ];
  for (const a of index) {
    const ar = await getKv<YearArchive | null>(yearArchiveKey(a.year), null);
    if (!ar) continue;
    // Buundo la saxay sanadka kadib (nidaamka ku jirta) ayaa ka mudan tii kaydka
    const own = new Set(a.examIds || []);
    const key = (m: ExamMark) => `${m.examId}|${m.studentId}|${m.subjectId}`;
    const merged = new Map(ar.marks.map((m) => [key(m), m] as const));
    for (const m of live) if (own.has(m.examId)) merged.set(key(m), m);
    periods.push({
      year: ar.year,
      current: false,
      classes: ar.classes,
      subjects: ar.subjects,
      exams: ar.exams,
      marks: [...merged.values()],
      studentClass: new Map(ar.studentList.map((s) => [s.id, s.classId] as const)),
      names: new Map(ar.studentList.map((s) => [s.id, { fullName: s.fullName, arabicName: s.arabicName }] as const)),
      moves: new Map(ar.moves.map((m) => [m.studentId, m.toClassId] as const)),
      attendance: ar.attendanceSummary || {},
    });
  }
  return periods;
}

const readAllStudentRows = async () =>
  (await db
    .prepare('SELECT id, rollNumber, fullName, arabicName, classId, status, isDeleted FROM students ORDER BY fullName ASC')
    .all()) as unknown as Pick<DbStudentRow, 'id' | 'rollNumber' | 'fullName' | 'arabicName' | 'classId' | 'status' | 'isDeleted'>[];

app.get('/api/exam-results/people', requireAuth, requireRoles(YEAR_VIEW_ROLES, 'Natiijooyinka'), async (_req: AuthenticatedRequest, res: Response) => {
  const [periods, rows] = await Promise.all([readResultPeriods(), readAllStudentRows()]);
  const classes = periods[0].classes;
  const years = new Map<string, Set<string>>();
  for (const p of periods) {
    for (const m of p.marks) {
      if (!years.has(m.studentId)) years.set(m.studentId, new Set());
      years.get(m.studentId)!.add(p.year);
    }
  }
  const known = new Set(rows.map((r) => r.id));
  const people = rows
    .filter((r) => !r.isDeleted || years.has(r.id))
    .map((r) => ({
      id: r.id,
      fullName: r.fullName,
      arabicName: r.arabicName,
      status: r.isDeleted ? 'Deleted' : r.status,
      classId: r.classId,
      className: classes.find((c) => c.id === r.classId)?.name || '',
      years: [...(years.get(r.id) || [])],
    }));
  // Arday gebi ahaanba laga tirtiray liiska laakiin natiijo leh
  for (const [id, ys] of years) {
    if (known.has(id)) continue;
    const n = periods.map((p) => p.names.get(id)).find(Boolean);
    people.push({ id, fullName: n?.fullName || `Arday la tirtiray (${id})`, arabicName: n?.arabicName || '', status: 'Deleted', classId: '', className: '', years: [...ys] });
  }
  res.json({ people, years: periods.filter((p) => p.marks.length > 0 || p.current).map((p) => p.year) });
});

app.get('/api/exam-results/people/:id', requireAuth, requireRoles(YEAR_VIEW_ROLES, 'Natiijooyinka'), async (req: AuthenticatedRequest, res: Response) => {
  const id = String(req.params.id);
  const [periods, rows] = await Promise.all([readResultPeriods(), readAllStudentRows()]);
  const row = rows.find((r) => r.id === id);
  const label = (list: SchoolClass[], cid: string) => {
    const c = list.find((x) => x.id === cid) || periods[0].classes.find((x) => x.id === cid);
    return c ? `${c.name} · ${c.shift || 'Subax'}` : '';
  };
  const results = periods
    .map((p) => {
      const ms = p.marks.filter((m) => m.studentId === id);
      if (ms.length === 0) return null;
      const cid = makeSittingClass(p.subjects, p.classes)(ms, p.studentClass.get(id) || row?.classId || '');
      let subs = getSubjectsForClass(p.subjects, p.classes, cid, { includeUnassigned: false });
      if (!subs.some((s) => ms.some((m) => m.subjectId === s.id))) {
        const used = new Set(ms.map((m) => m.subjectId));
        subs = p.subjects.filter((s) => used.has(s.id));
      }
      const subIds = subs.map((s) => s.id);
      const exams = p.exams.filter((e) => ms.some((m) => m.examId === e.id));
      const perExam = exams.map((e) => ({ e, r: classResult(ms.filter((m) => m.examId === e.id), subIds) }));
      const got = perExam.reduce((a, x) => a + x.r.got, 0);
      const max = perExam.reduce((a, x) => a + x.r.max, 0);
      return {
        year: p.year,
        current: p.current,
        className: label(p.classes, cid),
        toClass: p.moves.has(id) ? label(p.classes, p.moves.get(id)!) : '',
        exams: perExam.map((x) => ({ id: x.e.id, title: x.e.title, got: x.r.got, max: x.r.max, pct: x.r.pct })),
        subjects: subs.map((s) => ({
          id: s.id,
          name: s.nameArabic || s.nameSomali,
          nameSomali: s.nameSomali,
          nameArabic: s.nameArabic,
          marks: exams.map((e) => {
            const m = ms.find((y) => y.examId === e.id && y.subjectId === s.id);
            return m ? { got: Number(m.marksObtained) || 0, max: Number(m.maxMarks) || 0, remarks: m.remarks || '' } : null;
          }),
        })),
        got: Math.round(got * 10) / 10,
        max: Math.round(max * 10) / 10,
        pct: max > 0 ? (got / max) * 100 : 0,
        attendance: p.attendance[id] || null,
      };
    })
    .filter(Boolean);
  res.json({ results });
});


// ============================================================
// DUGSIYADA (platform): abuur, hakin, koodh, password-ka maamulaha
// ============================================================
const sendSchoolError = (res: Response, err: unknown) => {
  if (err instanceof SchoolError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  throw err;
};
const logPlatform = (req: AuthenticatedRequest, action: AuditLog['action'], resource: string, details: string) => {
  const actor = req.authUser!;
  return insertAuditLog({
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action,
    module: 'Dugsiyada',
    resource,
    status: 'Success',
    details,
    ipAddress: getClientIp(req),
  });
};

app.get('/api/platform/schools', requireAuth, requirePlatformAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  res.json({ schools: await listSchoolSummaries() });
});

app.post('/api/platform/schools', requireAuth, requirePlatformAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const b = req.body || {};
  const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  let logoUrl = typeof b.logoUrl === 'string' ? b.logoUrl.trim() : '';
  if (logoUrl && !/^(data:image\/(png|jpe?g|webp);base64,|https:\/\/)/i.test(logoUrl)) logoUrl = '';
  if (logoUrl.length > 4_000_000) {
    res.status(413).json({ error: 'Astaantu aad bay u weyn tahay. Dooro sawir ka yar 3 MB.' });
    return;
  }
  try {
    if (logoUrl) logoUrl = await externalizeImages(logoUrl);
    const out = await createSchool(
      {
        name: str(b.name),
        arabicName: str(b.arabicName),
        location: str(b.location),
        phone: str(b.phone, 60),
        academicYear: str(b.academicYear, 20),
        code: str(b.code, 12),
        adminName: str(b.adminName, 120),
        adminUsername: str(b.adminUsername, 60),
        logoUrl,
      },
      req.authUser!.username
    );
    await logPlatform(req, 'CREATE', `school:${out.school.id}`, `Dugsi cusub ayaa la abuuray: ${out.school.name} (koodh ${out.school.code}).`);
    res.status(201).json({ school: { id: out.school.id, name: out.school.name, code: out.school.code }, admin: out.admin });
  } catch (err) {
    sendSchoolError(res, err);
  }
});

app.patch('/api/platform/schools/:id', requireAuth, requirePlatformAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, code, status } = req.body || {};
    const school = await updateSchool(String(req.params.id), { name, code: code === undefined ? undefined : String(code), status });
    await logPlatform(req, 'UPDATE', `school:${school.id}`, `Dugsiga ${school.name}: koodh ${school.code}, xaalad ${school.status}.`);
    res.json({ ok: true });
  } catch (err) {
    sendSchoolError(res, err);
  }
});

app.post('/api/platform/schools/:id/reset-admin', requireAuth, requirePlatformAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const admin = await resetSchoolAdmin(String(req.params.id));
    await logPlatform(req, 'PASSWORD_RESET', `school:${req.params.id}`, `Password-ka maamulaha dugsiga (${admin.username}) dib ayaa loo dejiyay.`);
    res.json({ admin });
  } catch (err) {
    sendSchoolError(res, err);
  }
});

// Live ticket updates (Neon Realtime). Returns a short-lived sealed query that
// only reveals a fingerprint of the tickets collection; the browser re-fetches
// GET /api/tickets (role-filtered) when it changes. Called again to renew.
app.post('/api/realtime/tickets', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
  if (!realtimeEnabled) {
    res.status(503).json({ error: 'Realtime is not configured.' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ url: realtimeUrl, sealed: await sealTicketsVersion() });
});

// Student/Parent permitted endpoint to submit or reply to Support Tickets only
app.post('/api/tickets', requireAuth, blockTeachers('Support Desk'), blockStudents('Support Desk'), async (req: AuthenticatedRequest, res: Response) => {
  const actor = req.authUser!;
  const body = req.body || {};
  const tickets = await getKv<SupportTicket[]>('tickets', []);
  const ticketNum = `TKT-2026-${Math.floor(100 + Math.random() * 900)}`;
  const now = new Date().toISOString().substring(0, 16).replace('T', ' ');
  const newTicket: SupportTicket = {
    id: `TKT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    ticketNumber: ticketNum,
    requesterName: actor.fullName,
    requesterEmail: actor.email,
    subject: String(body.subject || 'Codsi Caawinaad'),
    category: body.category || 'General',
    priority: body.priority || 'Medium',
    status: 'Open',
    createdAt: now,
    messages: [
      {
        id: `MSG-${Date.now()}`,
        sender: actor.fullName,
        role: actor.role,
        text: String(body.initialMessage || ''),
        timestamp: now,
      },
    ],
  };
  await setKv('tickets', [newTicket, ...tickets]);
  await insertAuditLog({
    studentId: actor.linkedStudentId,
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: 'CREATE',
    module: 'Support Desk',
    resource: `ticket:${newTicket.id}`,
    status: 'Success',
    details: `${actor.fullName} ayaa furay tikidh cusub: ${ticketNum}.`,
    ipAddress: getClientIp(req),
  });
  res.status(201).json(newTicket);
});

app.post('/api/tickets/:id/reply', requireAuth, blockTeachers('Support Desk'), blockStudents('Support Desk'), async (req: AuthenticatedRequest, res: Response) => {
  const actor = req.authUser!;
  const { id } = req.params;
  const tickets = await getKv<SupportTicket[]>('tickets', []);
  const target = tickets.find((t) => t.id === id);
  if (!target) {
    res.status(404).json({ error: 'Ticket not found.' });
    return;
  }
  if (
    (actor.role === 'Student' || actor.role === 'Parent') &&
    target.requesterEmail.toLowerCase() !== actor.email.toLowerCase() &&
    target.requesterName.toLowerCase() !== actor.fullName.toLowerCase()
  ) {
    await recordUnauthorizedAccess(req, 'Support Desk', `ticket:${id}`, `Unauthorized ticket reply attempt by ${actor.username}.`);
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const now = new Date().toISOString().substring(0, 16).replace('T', ' ');
  const updated = tickets.map((t) =>
    t.id === id
      ? {
          ...t,
          messages: [
            ...t.messages,
            {
              id: `MSG-${Date.now()}`,
              sender: actor.fullName,
              role: actor.role,
              text: String(req.body?.message || ''),
              timestamp: now,
            },
          ],
        }
      : t
  );
  await setKv('tickets', updated);
  res.json({ ok: true });
});

// Live ticket list (polled by the frontend). Students/Parents only see their own tickets.
app.get('/api/tickets', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const actor = req.authUser!;
  const tickets = await getKv<SupportTicket[]>('tickets', []);
  if (actor.role === 'Student' || actor.role === 'Parent') {
    res.json(
      tickets.filter(
        (t) =>
          t.requesterEmail.toLowerCase() === actor.email.toLowerCase() ||
          t.requesterName.toLowerCase() === actor.fullName.toLowerCase()
      )
    );
    return;
  }
  res.json(tickets);
});

// Change the status of ONE ticket (staff only) without overwriting the rest of the list.
const TICKET_MANAGER_ROLES: UserRole[] = [
  'Super Admin',
  'Administrator',
  'Academic Manager',
  'Accountant',
  'HR Manager',
];
app.patch(
  '/api/tickets/:id/status',
  requireAuth,
  requireRoles(TICKET_MANAGER_ROLES, 'Support Desk'),
  async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const { id } = req.params;
    const status = req.body?.status;
    if (!['Open', 'In Progress', 'Resolved'].includes(status)) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const tickets = await getKv<SupportTicket[]>('tickets', []);
    if (!tickets.some((t) => t.id === id)) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    await setKv(
      'tickets',
      tickets.map((t) => (t.id === id ? { ...t, status } : t))
    );
    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'UPDATE',
      module: 'Support Desk',
      resource: `ticket:${id}`,
      status: 'Success',
      details: `Xaaladda tikidhka ${id} -> ${status}`,
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  }
);

app.post(
  '/api/admin/reset-seed',
  requireAuth,
  requireRoles(ACCOUNT_ADMIN_ROLES, 'Settings'),
  async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    try {
      await resetAllToSeed();
    } catch (err) {
      res.status(409).json({ error: (err as Error).message });
      return;
    }
    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'UPDATE',
      module: 'Settings',
      resource: 'admin/reset-seed',
      status: 'Success',
      details: `Xogtii asalka ahayd waxaa dib u soo celiyay ${actor.username}.`,
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  }
);

// ============================================================
// MODULE 1: ROLE-SCOPED GLOBAL SEARCH SYSTEM (/api/search)
// ============================================================
const ALL_SEARCH_CATEGORIES: Exclude<SearchCategory, 'all'>[] = [
  'students',
  'teachers',
  'staff',
  'classes',
  'subjects',
  'exams',
  'invoices',
];

function getAllowedSearchCategories(role: UserRole): Exclude<SearchCategory, 'all'>[] {
  switch (role) {
    case 'Super Admin':
    case 'Administrator':
      return ['students', 'teachers', 'staff', 'classes', 'subjects', 'exams', 'invoices'];
    case 'Academic Manager':
      return ['students', 'teachers', 'classes', 'subjects', 'exams'];
    case 'Accountant':
      return ['students', 'staff', 'invoices'];
    case 'HR Manager':
      return ['teachers', 'staff'];
    case 'Receptionist':
      return ['students', 'classes', 'invoices'];
    case 'Teacher':
      return ['students', 'classes', 'subjects', 'exams'];
    case 'Institute':
      return ['students', 'teachers', 'classes', 'subjects', 'exams'];
    default:
      return [];
  }
}

app.get('/api/search', requireAuth, blockTeachers('Global Search'), async (req: AuthenticatedRequest, res: Response) => {
  const actor = req.authUser!;
  if (actor.role === 'Student' || actor.role === 'Parent') {
    await recordUnauthorizedAccess(
      req,
      'Global Search',
      req.originalUrl,
      `${actor.role} (${actor.username}) ayaa isku dayay inuu galo Global Search maamulka.`
    );
    res.status(403).json({
      error: 'Forbidden: Ardayda iyo waalidiintu ma geli karaan raadinta guud ee maamulka.',
    });
    return;
  }

  const allowedCategories = getAllowedSearchCategories(actor.role);
  const requestedCategory =
    typeof req.query.category === 'string' && req.query.category.trim()
      ? (req.query.category.trim() as SearchCategory)
      : 'all';

  if (
    requestedCategory !== 'all' &&
    (!ALL_SEARCH_CATEGORIES.includes(requestedCategory as Exclude<SearchCategory, 'all'>) ||
      !allowedCategories.includes(requestedCategory as Exclude<SearchCategory, 'all'>))
  ) {
    await recordUnauthorizedAccess(
      req,
      'Global Search',
      req.originalUrl,
      `${actor.username} (${actor.role}) ayaa isku dayay raadin aan u bannaanayn: ${requestedCategory}.`
    );
    res.status(403).json({
      error: `Forbidden: Doorkaaga (${actor.role}) ma baari karo qaybta "${requestedCategory}".`,
    });
    return;
  }

  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const q = rawQuery.toLowerCase();
  const classFilter = typeof req.query.classId === 'string' ? req.query.classId.trim() : 'all';
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));
  const offset = (page - 1) * limit;

  const classes = await getKv<SchoolClass[]>('classes', []);
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const subjects = await getKv<Subject[]>('subjects', []);
  const teachers = await getKv<Teacher[]>('teachers', []);
  const staff = await getKv<StaffMember[]>('staff', []);
  const exams = await getKv<Examination[]>('exams', []);
  const invoices = await getKv<StudentInvoice[]>('invoices', []);
  const timetable = await getKv<TimetableSlot[]>('timetable', []);

  // Determine classes assigned to Teacher (if Teacher role)
  const teacherAssignedClassIds = new Set<string>();
  const teacherAssignedSubjectIds = new Set<string>();
  if (actor.role === 'Teacher' && actor.linkedTeacherId) {
    classes.forEach((c) => {
      if (c.classTeacherId === actor.linkedTeacherId) teacherAssignedClassIds.add(c.id);
    });
    subjects.forEach((s) => {
      if (s.teacherId === actor.linkedTeacherId) {
        teacherAssignedSubjectIds.add(s.id);
        if (s.classId) teacherAssignedClassIds.add(s.classId);
      }
    });
    timetable.forEach((t) => {
      if (t.teacherId === actor.linkedTeacherId) {
        teacherAssignedClassIds.add(t.classId);
        teacherAssignedSubjectIds.add(t.subjectId);
      }
    });
  }

  const studentRows = await db
    .prepare('SELECT * FROM students WHERE isDeleted = 0 ORDER BY fullName ASC')
    .all() as unknown as DbStudentRow[];
  const studentMap = new Map(studentRows.map((s) => [s.id, s]));

  const matchesText = (val: string | undefined | null) =>
    !q || (val || '').toLowerCase().includes(q);
  const isExactId = (val: string | undefined | null) =>
    Boolean(q) && (val || '').toLowerCase() === q;

  // 1. Students
  let matchedStudents: GlobalSearchStudentHit[] = [];
  if (allowedCategories.includes('students')) {
    matchedStudents = studentRows
      .filter((s) => {
        if (actor.role === 'Teacher' && teacherAssignedClassIds.size > 0 && !teacherAssignedClassIds.has(s.classId)) {
          return false;
        }
        if (classFilter !== 'all' && s.classId !== classFilter) return false;
        if (!q) return true;
        const baseMatch =
          matchesText(s.fullName) ||
          matchesText(s.arabicName) ||
          matchesText(s.id) ||
          matchesText(s.rollNumber);
        if (actor.role === 'Teacher') return baseMatch;
        return baseMatch || matchesText(s.guardianName) || matchesText(s.guardianPhone);
      })
      .sort((a, b) => {
        const aExact = isExactId(a.id) || isExactId(a.rollNumber) ? 0 : 1;
        const bExact = isExactId(b.id) || isExactId(b.rollNumber) ? 0 : 1;
        return aExact - bExact;
      })
      .map((s) => {
        const cls = classMap.get(s.classId);
        return {
          id: s.id,
          rollNumber: s.rollNumber,
          fullName: s.fullName,
          arabicName: s.arabicName,
          classId: s.classId,
          className: cls?.name || s.classId,
          section: s.section,
          shift: s.shift || cls?.shift || 'Subax',
          status: s.status,
          photoUrl: s.photoUrl,
          ...(actor.role !== 'Teacher'
            ? { guardianName: s.guardianName, guardianPhone: s.guardianPhone }
            : {}),
        };
      });
  }

  // 2. Teachers (no salary exposure)
  let matchedTeachers: { id: string; fullName: string; arabicName: string; specialization: string; phone?: string }[] = [];
  if (allowedCategories.includes('teachers')) {
    matchedTeachers = teachers
      .filter(
        (t) =>
          matchesText(t.id) ||
          matchesText(t.fullName) ||
          matchesText(t.arabicName) ||
          matchesText(t.specialization) ||
          matchesText(t.phone)
      )
      .map((t) => ({
        id: t.id,
        fullName: t.fullName,
        arabicName: t.arabicName,
        specialization: t.specialization,
        phone: t.phone,
      }));
  }

  // 3. Staff (excluded for Teachers)
  let matchedStaff: { id: string; fullName: string; roleTitle: string; department: string; phone?: string }[] = [];
  if (allowedCategories.includes('staff')) {
    matchedStaff = staff
      .filter(
        (stf) =>
          matchesText(stf.id) ||
          matchesText(stf.fullName) ||
          matchesText(stf.roleTitle) ||
          matchesText(stf.department) ||
          matchesText(stf.phone)
      )
      .map((stf) => ({
        id: stf.id,
        fullName: stf.fullName,
        roleTitle: stf.roleTitle,
        department: stf.department,
        phone: stf.phone,
      }));
  }

  // 4. Classes
  let matchedClasses: { id: string; name: string; section: string; shift: string; roomNumber: string }[] = [];
  if (allowedCategories.includes('classes')) {
    matchedClasses = classes
      .filter((c) => {
        if (actor.role === 'Teacher' && teacherAssignedClassIds.size > 0 && !teacherAssignedClassIds.has(c.id)) {
          return false;
        }
        if (classFilter !== 'all' && c.id !== classFilter) return false;
        return (
          matchesText(c.id) ||
          matchesText(c.name) ||
          matchesText(c.section) ||
          matchesText(c.shift) ||
          matchesText(c.roomNumber)
        );
      })
      .map((c) => ({
        id: c.id,
        name: c.name,
        section: c.section,
        shift: c.shift || 'Subax',
        roomNumber: c.roomNumber,
      }));
  }

  // 5. Subjects
  let matchedSubjects: { id: string; code: string; nameSomali: string; nameArabic: string; classId: string }[] = [];
  if (allowedCategories.includes('subjects')) {
    matchedSubjects = subjects
      .filter((sub) => {
        if (
          actor.role === 'Teacher' &&
          teacherAssignedSubjectIds.size > 0 &&
          !teacherAssignedSubjectIds.has(sub.id)
        ) {
          return false;
        }
        if (classFilter !== 'all' && sub.classId && sub.classId !== classFilter) return false;
        return (
          matchesText(sub.id) ||
          matchesText(sub.code) ||
          matchesText(sub.nameSomali) ||
          matchesText(sub.nameArabic)
        );
      })
      .map((sub) => ({
        id: sub.id,
        code: sub.code,
        nameSomali: sub.nameSomali,
        nameArabic: sub.nameArabic,
        classId: sub.classId,
      }));
  }

  // 6. Examinations
  let matchedExams: { id: string; title: string; term: string; academicYear: string; status: string; startDate: string }[] = [];
  if (allowedCategories.includes('exams')) {
    matchedExams = exams
      .filter(
        (ex) =>
          matchesText(ex.id) ||
          matchesText(ex.title) ||
          matchesText(ex.term) ||
          matchesText(ex.academicYear) ||
          matchesText(ex.status)
      )
      .map((ex) => ({
        id: ex.id,
        title: ex.title,
        term: ex.term,
        academicYear: ex.academicYear,
        status: ex.status,
        startDate: ex.startDate,
      }));
  }

  // 7. Invoices (excluded for Teachers)
  let matchedInvoices: {
    id: string;
    studentId: string;
    studentName: string;
    title: string;
    amount: number;
    balance: number;
    status: string;
    month: string;
  }[] = [];
  if (allowedCategories.includes('invoices')) {
    matchedInvoices = invoices
      .filter((inv) => {
        const stu = studentMap.get(inv.studentId);
        if (classFilter !== 'all' && stu?.classId !== classFilter) return false;
        return (
          matchesText(inv.id) ||
          matchesText(inv.studentId) ||
          matchesText(inv.title) ||
          matchesText(inv.month) ||
          matchesText(stu?.fullName)
        );
      })
      .map((inv) => ({
        id: inv.id,
        studentId: inv.studentId,
        studentName: studentMap.get(inv.studentId)?.fullName || inv.studentId,
        title: inv.title,
        amount: inv.amount,
        balance: inv.balance,
        status: inv.status,
        month: inv.month,
      }));
  }

  const counts: Record<Exclude<SearchCategory, 'all'>, number> = {
    students: matchedStudents.length,
    teachers: matchedTeachers.length,
    staff: matchedStaff.length,
    classes: matchedClasses.length,
    subjects: matchedSubjects.length,
    exams: matchedExams.length,
    invoices: matchedInvoices.length,
  };

  // Apply category filter & pagination
  const sliceFor = <T,>(cat: Exclude<SearchCategory, 'all'>, list: T[]): T[] => {
    if (requestedCategory !== 'all' && requestedCategory !== cat) return [];
    if (requestedCategory === cat) {
      return list.slice(offset, offset + limit);
    }
    // For 'all', paginate proportionally or slice each category cleanly by limit
    const perGroupLimit = Math.max(3, Math.ceil(limit / 2));
    return list.slice(offset, offset + perGroupLimit);
  };

  const pagedStudents = sliceFor('students', matchedStudents);
  const pagedTeachers = sliceFor('teachers', matchedTeachers);
  const pagedStaff = sliceFor('staff', matchedStaff);
  const pagedClasses = sliceFor('classes', matchedClasses);
  const pagedSubjects = sliceFor('subjects', matchedSubjects);
  const pagedExams = sliceFor('exams', matchedExams);
  const pagedInvoices = sliceFor('invoices', matchedInvoices);

  const totalMatches =
    requestedCategory === 'all'
      ? Object.values(counts).reduce((a, b) => a + b, 0)
      : counts[requestedCategory as Exclude<SearchCategory, 'all'>];

  const hasMore =
    requestedCategory === 'all'
      ? [
          matchedStudents.length,
          matchedTeachers.length,
          matchedStaff.length,
          matchedClasses.length,
          matchedSubjects.length,
          matchedExams.length,
          matchedInvoices.length,
        ].some((len) => len > offset + Math.max(3, Math.ceil(limit / 2)))
      : totalMatches > offset + limit;

  res.json({
    query: rawQuery,
    total: totalMatches,
    page,
    limit,
    hasMore,
    allowedCategories,
    counts,
    groups: {
      students: pagedStudents,
      teachers: pagedTeachers,
      staff: pagedStaff,
      classes: pagedClasses,
      subjects: pagedSubjects,
      exams: pagedExams,
      invoices: pagedInvoices,
    },
  });
});

// ============================================================
// MODULE 2: STAFF ATTENDANCE ENDPOINTS (STRICTLY FORBIDDEN FOR TEACHERS)
// ============================================================
const handleGetStaffAttendance = async (req: AuthenticatedRequest, res: Response) => {
  const dateFilter = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  const staffIdFilter = typeof req.query.staffId === 'string' ? req.query.staffId.trim() : '';

  let rows = await db
    .prepare('SELECT * FROM staff_attendance ORDER BY date DESC, personName ASC')
    .all() as unknown as StaffAttendanceRecord[];

  if (dateFilter) {
    rows = rows.filter((r) => r.date === dateFilter);
  }
  if (staffIdFilter) {
    rows = rows.filter((r) => r.staffId === staffIdFilter);
  }
  res.json(rows);
};

app.get(
  '/api/staff-attendance',
  requireAuth,
  requireRoles(STAFF_ATTENDANCE_ROLES, 'Staff Attendance'),
  handleGetStaffAttendance
);

app.get(
  '/api/staff-attendance/reports',
  requireAuth,
  requireRoles(STAFF_ATTENDANCE_ROLES, 'Staff Attendance'),
  async (req: AuthenticatedRequest, res: Response) => {
    const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
    const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';

    let rows = await db
      .prepare('SELECT * FROM staff_attendance ORDER BY date DESC, personName ASC')
      .all() as unknown as StaffAttendanceRecord[];

    if (dateFrom) rows = rows.filter((r) => r.date >= dateFrom);
    if (dateTo) rows = rows.filter((r) => r.date <= dateTo);

    const summary = {
      total: rows.length,
      present: rows.filter((r) => r.status === 'Present').length,
      absent: rows.filter((r) => r.status === 'Absent').length,
      late: rows.filter((r) => r.status === 'Late').length,
      excused: rows.filter((r) => r.status === 'Excused').length,
    };
    res.json({ summary, records: rows });
  }
);

app.post(
  '/api/staff-attendance',
  requireAuth,
  requireRoles(STAFF_ATTENDANCE_ROLES, 'Staff Attendance'),
  async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const body = req.body || {};
    const items: any[] = Array.isArray(body.records) ? body.records : [body];

    const staffList = await getKv<StaffMember[]>('staff', []);
    const teacherList = await getKv<Teacher[]>('teachers', []);

    const upsertStmt = await db.prepare(`
      INSERT INTO staff_attendance (
        id, date, staffId, personName, department, roleTitle, status, checkInTime, checkOutTime, remarks, recordedBy
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = excluded.status,
        checkInTime = excluded.checkInTime,
        checkOutTime = excluded.checkOutTime,
        remarks = excluded.remarks,
        recordedBy = excluded.recordedBy,
        updatedAt = datetime('now')
    `);

    const saved: StaffAttendanceRecord[] = [];
    for (const item of items) {
      if (!item.staffId || !item.date) continue;
      const stf = staffList.find((s) => s.id === item.staffId);
      const tch = teacherList.find((t) => t.id === item.staffId);
      const id = item.id || `SATT-${item.date}-${item.staffId}`;
      const personName = item.personName || stf?.fullName || tch?.fullName || item.staffId;
      const department = item.department || stf?.department || (tch ? 'Teaching' : 'Administration');
      const roleTitle = item.roleTitle || stf?.roleTitle || (tch ? 'Macallin' : 'Shaqaale');
      const status = ['Present', 'Absent', 'Late', 'Excused'].includes(item.status) ? item.status : 'Present';
      const checkInTime = typeof item.checkInTime === 'string' ? item.checkInTime : '07:15';
      const checkOutTime = typeof item.checkOutTime === 'string' ? item.checkOutTime : '13:30';
      const remarks = typeof item.remarks === 'string' ? item.remarks : '';

      await upsertStmt.run(
        id,
        item.date,
        item.staffId,
        personName,
        department,
        roleTitle,
        status,
        checkInTime,
        checkOutTime,
        remarks,
        actor.username
      );
      const row = await db.prepare('SELECT * FROM staff_attendance WHERE id = ?').get(id) as unknown as StaffAttendanceRecord;
      if (row) saved.push(row);
    }

    if (saved.length === 0) {
      res.status(400).json({ error: 'Fadlan soo dir xog sax ah (date iyo staffId).' });
      return;
    }

    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'CREATE',
      module: 'Staff Attendance',
      resource: `staff_attendance:${saved[0].date}`,
      status: 'Success',
      details: `${actor.fullName} ayaa diiwaangeliyay xaadirinta ${saved.length} shaqaale/macallin (${saved[0].date}).`,
      ipAddress: getClientIp(req),
    });

    res.status(201).json(Array.isArray(body.records) ? saved : saved[0]);
  }
);

const handleUpdateStaffAttendance = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const actor = req.authUser!;
  const existing = await db
    .prepare('SELECT * FROM staff_attendance WHERE id = ?')
    .get(id) as unknown as StaffAttendanceRecord | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Diiwaanka xaadirinta shaqaalaha lama helin.' });
    return;
  }
  const updates = req.body || {};
  const nextStatus = ['Present', 'Absent', 'Late', 'Excused'].includes(updates.status)
    ? updates.status
    : existing.status;

  await db.prepare(`
    UPDATE staff_attendance
    SET status = ?, checkInTime = ?, checkOutTime = ?, remarks = ?, recordedBy = ?, updatedAt = datetime('now')
    WHERE id = ?
  `).run(
    nextStatus,
    updates.checkInTime ?? existing.checkInTime ?? '',
    updates.checkOutTime ?? existing.checkOutTime ?? '',
    updates.remarks ?? existing.remarks ?? '',
    actor.username,
    id
  );

  await insertAuditLog({
    username: actor.username,
    user: `${actor.fullName} (${actor.username})`,
    role: actor.role,
    action: 'UPDATE',
    module: 'Staff Attendance',
    resource: `staff_attendance:${id}`,
    status: 'Success',
    details: `Waxaa la cusboonaysiiyay xaadirinta ${existing.personName || existing.staffId} (${existing.date}) -> ${nextStatus}.`,
    ipAddress: getClientIp(req),
  });

  const updated = await db.prepare('SELECT * FROM staff_attendance WHERE id = ?').get(id) as unknown as StaffAttendanceRecord;
  res.json(updated);
};

app.put(
  '/api/staff-attendance/:id',
  requireAuth,
  requireRoles(STAFF_ATTENDANCE_ROLES, 'Staff Attendance'),
  handleUpdateStaffAttendance
);
app.patch(
  '/api/staff-attendance/:id',
  requireAuth,
  requireRoles(STAFF_ATTENDANCE_ROLES, 'Staff Attendance'),
  handleUpdateStaffAttendance
);

app.delete(
  '/api/staff-attendance/:id',
  requireAuth,
  requireRoles(STAFF_ATTENDANCE_ROLES, 'Staff Attendance'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const actor = req.authUser!;
    const existing = await db
      .prepare('SELECT * FROM staff_attendance WHERE id = ?')
      .get(id) as unknown as StaffAttendanceRecord | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Diiwaanka lama helin.' });
      return;
    }
    await db.prepare('DELETE FROM staff_attendance WHERE id = ?').run(id);

    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'DELETE',
      module: 'Staff Attendance',
      resource: `staff_attendance:${id}`,
      status: 'Success',
      details: `Waxaa la tirtiray diiwaanka xaadirinta ${existing.personName || existing.staffId} (${existing.date}).`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, id });
  }
);

// ============================================================
// MODULE 3: EXAMINATION ID CARD GENERATOR & CRUD (/api/exam-cards*)
// ============================================================
app.get(
  '/api/exam-cards/batches',
  requireAuth,
  requireRoles(EXAM_CARD_ROLES, 'Examination Cards'),
  async (req: AuthenticatedRequest, res: Response) => {
    const academicYear = typeof req.query.academicYear === 'string' ? req.query.academicYear.trim() : '';
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    const examTitle = typeof req.query.examTitle === 'string' ? req.query.examTitle.trim().toLowerCase() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    let batches = await db
      .prepare('SELECT * FROM exam_card_batches WHERE isDeleted = 0 ORDER BY createdAt DESC, id DESC')
      .all() as unknown as ExamCardBatch[];

    if (academicYear && academicYear !== 'all') {
      batches = batches.filter((b) => b.academicYear === academicYear);
    }
    if (classId && classId !== 'all') {
      batches = batches.filter((b) => b.classId === classId);
    }
    if (examTitle) {
      batches = batches.filter((b) => b.examTitle.toLowerCase().includes(examTitle));
    }
    if (search) {
      batches = batches.filter(
        (b) =>
          b.id.toLowerCase().includes(search) ||
          b.examTitle.toLowerCase().includes(search) ||
          b.className.toLowerCase().includes(search) ||
          b.academicYear.toLowerCase().includes(search) ||
          b.createdBy.toLowerCase().includes(search)
      );
    }

    res.json(batches);
  }
);

app.get(
  '/api/exam-cards',
  requireAuth,
  requireRoles(EXAM_CARD_ROLES, 'Examination Cards'),
  async (req: AuthenticatedRequest, res: Response) => {
    const batchId = typeof req.query.batchId === 'string' ? req.query.batchId.trim() : '';
    const academicYear = typeof req.query.academicYear === 'string' ? req.query.academicYear.trim() : '';
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    const examTitle = typeof req.query.examTitle === 'string' ? req.query.examTitle.trim().toLowerCase() : '';
    const studentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    let cards = (await db
      .prepare('SELECT * FROM exam_cards WHERE isDeleted = 0 ORDER BY batchId DESC, rollNumber ASC, studentName ASC')
      .all())
      .map((r: any) => ({ ...r, isDeleted: Boolean(r.isDeleted) })) as ExamCard[];

    if (batchId && batchId !== 'all') {
      cards = cards.filter((c) => c.batchId === batchId);
    }
    if (academicYear && academicYear !== 'all') {
      cards = cards.filter((c) => c.academicYear === academicYear);
    }
    if (classId && classId !== 'all') {
      cards = cards.filter((c) => c.classId === classId);
    }
    if (examTitle) {
      cards = cards.filter((c) => c.examTitle.toLowerCase().includes(examTitle));
    }
    if (studentId) {
      cards = cards.filter((c) => c.studentId === studentId);
    }
    if (search) {
      cards = cards.filter(
        (c) =>
          c.id.toLowerCase().includes(search) ||
          c.studentId.toLowerCase().includes(search) ||
          c.studentName.toLowerCase().includes(search) ||
          c.rollNumber.toLowerCase().includes(search) ||
          c.className.toLowerCase().includes(search) ||
          c.examTitle.toLowerCase().includes(search)
      );
    }

    res.json(cards);
  }
);

app.post(
  '/api/exam-cards/generate',
  requireAuth,
  requireRoles(EXAM_CARD_ROLES, 'Examination Cards'),
  async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const body = req.body || {};

    const classId = typeof body.classId === 'string' ? body.classId.trim() : '';
    const sectionFilter = typeof body.section === 'string' ? body.section.trim() : '';
    const academicYear = typeof body.academicYear === 'string' ? body.academicYear.trim() : '2026–2027';
    const examId = typeof body.examId === 'string' ? body.examId.trim() : undefined;
    const examTitle = typeof body.examTitle === 'string' ? body.examTitle.trim() : '';
    const examDate = typeof body.examDate === 'string' ? body.examDate.trim() : new Date().toISOString().substring(0, 10);
    const instructions = typeof body.instructions === 'string' ? body.instructions.trim() : '';
    const cardsPerPage: 5 | 8 = Number(body.cardsPerPage) === 5 ? 5 : 8;
    const selectedStudentIds: string[] | null = Array.isArray(body.studentIds) && body.studentIds.length > 0
      ? body.studentIds.map(String)
      : null;
    const includeInactive = Boolean(body.includeInactive);
    const regenerate = Boolean(body.regenerate);

    if (!classId || !examTitle || !academicYear) {
      res.status(400).json({ error: 'Fadlan dooro Fasalka, Imtixaanka, iyo Sanad Dugsiyeedka.' });
      return;
    }

    const classes = await getKv<SchoolClass[]>('classes', []);
    const targetClass = classes.find((c) => c.id === classId);
    if (!targetClass) {
      res.status(404).json({ error: 'Fasalka la doortay lama helin.' });
      return;
    }

    let candidateStudents = await db
      .prepare('SELECT * FROM students WHERE isDeleted = 0 AND classId = ? ORDER BY CAST(rollNumber AS INTEGER) ASC, fullName ASC')
      .all(classId) as unknown as DbStudentRow[];

    if (sectionFilter && sectionFilter !== 'all') {
      candidateStudents = candidateStudents.filter((s) => s.section === sectionFilter);
    }

    if (selectedStudentIds) {
      const idSet = new Set(selectedStudentIds);
      candidateStudents = candidateStudents.filter((s) => idSet.has(s.id));
    }

    let skippedInactiveCount = 0;
    const eligibleStudents = candidateStudents.filter((s) => {
      if (s.status === 'Active') return true;
      if (includeInactive || (selectedStudentIds && selectedStudentIds.includes(s.id))) {
        return true;
      }
      skippedInactiveCount++;
      return false;
    });

    if (eligibleStudents.length === 0) {
      res.status(400).json({
        error: 'Ma jiraan arday firfircoon oo ku jira fasalkan oo kaarar loo samayn karo.',
        skippedInactiveCount,
      });
      return;
    }

    // Check existing non-deleted cards for same (studentId, classId, academicYear, examTitle)
    const existingCards = await db
      .prepare(
        `SELECT * FROM exam_cards
         WHERE isDeleted = 0 AND classId = ? AND academicYear = ? AND lower(examTitle) = lower(?)`
      )
      .all(classId, academicYear, examTitle) as unknown as ExamCard[];
    const existingByStudent = new Map(existingCards.map((c) => [c.studentId, c]));

    const toCreate: DbStudentRow[] = [];
    const toRegenerate: { student: DbStudentRow; cardId: string }[] = [];
    let skippedDuplicateCount = 0;

    for (const st of eligibleStudents) {
      const existing = existingByStudent.get(st.id);
      if (existing) {
        if (regenerate) {
          toRegenerate.push({ student: st, cardId: existing.id });
        } else {
          skippedDuplicateCount++;
        }
      } else {
        toCreate.push(st);
      }
    }

    if (toCreate.length === 0 && toRegenerate.length === 0) {
      res.status(409).json({
        error: `Dhammaan ardayda fasalkan (${skippedDuplicateCount}) waxay horay u haystaan kaararka "${examTitle}" ee sanadka ${academicYear}. Dooro "Dib u cusboonaysii" haddii aad rabto inaad dib u soo saarto.`,
        skippedDuplicateCount,
        skippedInactiveCount,
      });
      return;
    }

    const nowIso = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const batchId = `ECB-${Date.now().toString(36).toUpperCase()}-${Math.floor(10 + Math.random() * 90)}`;

    const insertCardStmt = await db.prepare(`
      INSERT INTO exam_cards (
        id, batchId, studentId, rollNumber, studentName, studentArabicName, photoUrl,
        classId, className, section, shift, academicYear, examId, examTitle, examDate,
        instructions, seatNumber, status, isDeleted
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 0)
    `);

    const updateCardStmt = await db.prepare(`
      UPDATE exam_cards SET
        rollNumber = ?,
        studentName = ?,
        studentArabicName = ?,
        photoUrl = ?,
        className = ?,
        section = ?,
        shift = ?,
        examDate = ?,
        instructions = ?,
        status = 'Active',
        updatedAt = datetime('now')
      WHERE id = ?
    `);

    const createdCards: ExamCard[] = [];
    const existingCardSeqBase =
      (await db.prepare('SELECT COUNT(*) as cnt FROM exam_cards').get() as { cnt: number }).cnt + 1;

    await db.transaction(async () => {
      if (toCreate.length > 0) {
        await db.prepare(`
          INSERT INTO exam_card_batches (
            id, academicYear, examId, examTitle, classId, className, section, shift,
            examDate, instructions, cardsPerPage, studentCount, cardCount,
            createdBy, createdByUsername, createdAt, updatedAt, status, isDeleted
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 0)
        `).run(
          batchId,
          academicYear,
          examId || null,
          examTitle,
          targetClass.id,
          targetClass.name,
          sectionFilter && sectionFilter !== 'all' ? sectionFilter : targetClass.section,
          targetClass.shift || 'Subax',
          examDate,
          instructions,
          cardsPerPage,
          eligibleStudents.length,
          toCreate.length,
          actor.fullName,
          actor.username,
          nowIso,
          nowIso
        );

        for (const [idx, st] of toCreate.entries()) {
          const cardId = `EC-${new Date().getFullYear()}-${String(existingCardSeqBase + idx).padStart(4, '0')}-${Math.floor(10 + Math.random() * 89)}`;
          const seatNo = `K-${st.rollNumber || idx + 1}`;
          await insertCardStmt.run(
            cardId,
            batchId,
            st.id,
            st.rollNumber,
            st.fullName,
            st.arabicName || '',
            st.photoUrl || '',
            targetClass.id,
            targetClass.name,
            st.section || targetClass.section,
            st.shift || targetClass.shift || 'Subax',
            academicYear,
            examId || null,
            examTitle,
            examDate,
            instructions,
            seatNo
          );
          const inserted = await db.prepare('SELECT * FROM exam_cards WHERE id = ?').get(cardId) as any;
          if (inserted) createdCards.push({ ...inserted, isDeleted: false });
        }
      }

      for (const item of toRegenerate) {
        await updateCardStmt.run(
          item.student.rollNumber,
          item.student.fullName,
          item.student.arabicName || '',
          item.student.photoUrl || '',
          targetClass.name,
          item.student.section || targetClass.section,
          item.student.shift || targetClass.shift || 'Subax',
          examDate,
          instructions,
          item.cardId
        );
        const refreshed = await db.prepare('SELECT * FROM exam_cards WHERE id = ?').get(item.cardId) as any;
        if (refreshed) createdCards.push({ ...refreshed, isDeleted: false });
      }
    });

    const batchRow =
      toCreate.length > 0
        ? (await db.prepare('SELECT * FROM exam_card_batches WHERE id = ?').get(batchId) as unknown as ExamCardBatch)
        : null;

    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: toCreate.length > 0 ? 'CREATE' : 'UPDATE',
      module: 'Examination Cards',
      resource: batchRow ? `batch:${batchRow.id}` : `class:${classId}`,
      status: 'Success',
      details: `${actor.fullName} ayaa soo saaray ${toCreate.length} kaar cusub (dib u cusboonaysiin: ${toRegenerate.length}, la booday duplicate: ${skippedDuplicateCount}) fasalka ${targetClass.name} (${targetClass.section}) ee imtixaanka "${examTitle}".`,
      ipAddress: getClientIp(req),
    });

    res.status(201).json({
      batch: batchRow,
      cards: createdCards,
      createdCount: toCreate.length,
      regeneratedCount: toRegenerate.length,
      skippedDuplicateCount,
      skippedInactiveCount,
    });
  }
);

app.put(
  '/api/exam-cards/batches/:id',
  requireAuth,
  requireRoles(EXAM_CARD_ROLES, 'Examination Cards'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const actor = req.authUser!;
    const existing = await db
      .prepare('SELECT * FROM exam_card_batches WHERE id = ? AND isDeleted = 0')
      .get(id) as unknown as ExamCardBatch | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Batch-ka kaararka lama helin.' });
      return;
    }

    const body = req.body || {};
    const nextExamTitle = typeof body.examTitle === 'string' && body.examTitle.trim() ? body.examTitle.trim() : existing.examTitle;
    const nextAcademicYear = typeof body.academicYear === 'string' && body.academicYear.trim() ? body.academicYear.trim() : existing.academicYear;
    const nextExamDate = typeof body.examDate === 'string' && body.examDate.trim() ? body.examDate.trim() : existing.examDate;
    const nextInstructions = typeof body.instructions === 'string' ? body.instructions : existing.instructions;
    const nextCardsPerPage: 5 | 8 = body.cardsPerPage !== undefined ? (Number(body.cardsPerPage) === 5 ? 5 : 8) : (existing.cardsPerPage === 5 ? 5 : 8);
    const nextStatus = ['Active', 'Archived'].includes(body.status) ? body.status : existing.status;

    await db.prepare(`
      UPDATE exam_card_batches
      SET academicYear = ?, examTitle = ?, examDate = ?, instructions = ?, cardsPerPage = ?, status = ?, updatedAt = datetime('now')
      WHERE id = ?
    `).run(nextAcademicYear, nextExamTitle, nextExamDate, nextInstructions, nextCardsPerPage, nextStatus, id);

    // Propagate updated period/date/instructions to cards in this batch
    await db.prepare(`
      UPDATE exam_cards
      SET academicYear = ?, examTitle = ?, examDate = ?, instructions = ?, updatedAt = datetime('now')
      WHERE batchId = ? AND isDeleted = 0
    `).run(nextAcademicYear, nextExamTitle, nextExamDate, nextInstructions, id);

    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'UPDATE',
      module: 'Examination Cards',
      resource: `batch:${id}`,
      status: 'Success',
      details: `Waxaa la cusboonaysiiyay batch-ka kaararka ${id} (${nextExamTitle}).`,
      ipAddress: getClientIp(req),
    });

    const updatedBatch = await db.prepare('SELECT * FROM exam_card_batches WHERE id = ?').get(id) as unknown as ExamCardBatch;
    res.json(updatedBatch);
  }
);

app.post(
  '/api/exam-cards/batches/:id/regenerate',
  requireAuth,
  requireRoles(EXAM_CARD_ROLES, 'Examination Cards'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const actor = req.authUser!;
    const batch = await db
      .prepare('SELECT * FROM exam_card_batches WHERE id = ? AND isDeleted = 0')
      .get(id) as unknown as ExamCardBatch | undefined;

    if (!batch) {
      res.status(404).json({ error: 'Batch-ka kaararka lama helin.' });
      return;
    }

    const classes = await getKv<SchoolClass[]>('classes', []);
    const cls = classes.find((c) => c.id === batch.classId);
    const activeCards = await db
      .prepare('SELECT * FROM exam_cards WHERE batchId = ? AND isDeleted = 0')
      .all(id) as unknown as ExamCard[];

    let refreshedCount = 0;
    for (const card of activeCards) {
      const stu = await db
        .prepare('SELECT * FROM students WHERE id = ? AND isDeleted = 0')
        .get(card.studentId) as unknown as DbStudentRow | undefined;
      if (!stu) continue;
      await db.prepare(`
        UPDATE exam_cards SET
          rollNumber = ?,
          studentName = ?,
          studentArabicName = ?,
          photoUrl = ?,
          className = ?,
          section = ?,
          shift = ?,
          updatedAt = datetime('now')
        WHERE id = ?
      `).run(
        stu.rollNumber,
        stu.fullName,
        stu.arabicName || '',
        stu.photoUrl || '',
        cls?.name || card.className,
        stu.section || card.section,
        stu.shift || cls?.shift || card.shift,
        card.id
      );
      refreshedCount++;
    }

    await db.prepare(`UPDATE exam_card_batches SET updatedAt = datetime('now') WHERE id = ?`).run(id);

    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'UPDATE',
      module: 'Examination Cards',
      resource: `batch:${id}/regenerate`,
      status: 'Success',
      details: `Batch-ka ${id} waxaa dib loogu cusboonaysiiyay xogta dhabta ah ee ${refreshedCount} arday.`,
      ipAddress: getClientIp(req),
    });

    const cards = (await db
      .prepare('SELECT * FROM exam_cards WHERE batchId = ? AND isDeleted = 0 ORDER BY rollNumber ASC')
      .all(id))
      .map((r: any) => ({ ...r, isDeleted: Boolean(r.isDeleted) })) as ExamCard[];

    res.json({ ok: true, refreshedCount, cards });
  }
);

app.delete(
  '/api/exam-cards/batches/:id',
  requireAuth,
  requireRoles(EXAM_CARD_ROLES, 'Examination Cards'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const actor = req.authUser!;
    const existing = await db
      .prepare('SELECT * FROM exam_card_batches WHERE id = ? AND isDeleted = 0')
      .get(id) as unknown as ExamCardBatch | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Batch-ka lama helin.' });
      return;
    }

    const deletedAt = new Date().toISOString();
    await db.transaction(async () => {
      await db.prepare(
        `UPDATE exam_card_batches SET isDeleted = 1, status = 'Deleted', updatedAt = datetime('now') WHERE id = ?`
      ).run(id);
      await db.prepare(
        `UPDATE exam_cards SET isDeleted = 1, status = 'Deleted', deletedAt = ?, deletedBy = ?, updatedAt = datetime('now') WHERE batchId = ? AND isDeleted = 0`
      ).run(deletedAt, actor.username, id);
    });

    await insertAuditLog({
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'DELETE',
      module: 'Examination Cards',
      resource: `batch:${id}`,
      status: 'Success',
      details: `${actor.fullName} ayaa tirtiray batch-ka kaararka imtixaanka ${id} (${existing.examTitle} - ${existing.className}). Xogta ardayda iyo natiijooyinka waa la ilaaliyay.`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, id });
  }
);

app.put(
  '/api/exam-cards/:id',
  requireAuth,
  requireRoles(EXAM_CARD_ROLES, 'Examination Cards'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const actor = req.authUser!;
    const existing = await db
      .prepare('SELECT * FROM exam_cards WHERE id = ? AND isDeleted = 0')
      .get(id) as unknown as ExamCard | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Kaarka imtixaanka lama helin.' });
      return;
    }

    const updates = req.body || {};
    const nextExamTitle = typeof updates.examTitle === 'string' && updates.examTitle.trim() ? updates.examTitle.trim() : existing.examTitle;
    const nextAcademicYear = typeof updates.academicYear === 'string' && updates.academicYear.trim() ? updates.academicYear.trim() : existing.academicYear;
    const nextExamDate = typeof updates.examDate === 'string' && updates.examDate.trim() ? updates.examDate.trim() : existing.examDate;
    const nextInstructions = typeof updates.instructions === 'string' ? updates.instructions : existing.instructions;
    const nextSeatNumber = typeof updates.seatNumber === 'string' ? updates.seatNumber : existing.seatNumber;
    const nextStatus = ['Active', 'Revoked'].includes(updates.status) ? updates.status : existing.status;

    await db.prepare(`
      UPDATE exam_cards
      SET examTitle = ?, academicYear = ?, examDate = ?, instructions = ?, seatNumber = ?, status = ?, updatedAt = datetime('now')
      WHERE id = ?
    `).run(nextExamTitle, nextAcademicYear, nextExamDate, nextInstructions, nextSeatNumber, nextStatus, id);

    await insertAuditLog({
      studentId: existing.studentId,
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'UPDATE',
      module: 'Examination Cards',
      resource: `exam_card:${id}`,
      status: 'Success',
      details: `Kaarka imtixaanka ${id} (${existing.studentName}) waxaa wax ka beddelay ${actor.username}.`,
      ipAddress: getClientIp(req),
    });

    const updated = await db.prepare('SELECT * FROM exam_cards WHERE id = ?').get(id) as any;
    res.json({ ...updated, isDeleted: Boolean(updated.isDeleted) });
  }
);

app.delete(
  '/api/exam-cards/:id',
  requireAuth,
  requireRoles(EXAM_CARD_ROLES, 'Examination Cards'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const actor = req.authUser!;
    const existing = await db
      .prepare('SELECT * FROM exam_cards WHERE id = ? AND isDeleted = 0')
      .get(id) as unknown as ExamCard | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Kaarka imtixaanka lama helin.' });
      return;
    }

    const deletedAt = new Date().toISOString();
    await db.prepare(`
      UPDATE exam_cards
      SET isDeleted = 1, status = 'Deleted', deletedAt = ?, deletedBy = ?, updatedAt = datetime('now')
      WHERE id = ?
    `).run(deletedAt, actor.username, id);

    // Update parent batch card count cleanly
    const remainingCount = (
      await db
        .prepare('SELECT COUNT(*) as cnt FROM exam_cards WHERE batchId = ? AND isDeleted = 0')
        .get(existing.batchId) as { cnt: number }
    ).cnt;
    await db.prepare(`UPDATE exam_card_batches SET cardCount = ?, updatedAt = datetime('now') WHERE id = ?`).run(
      remainingCount,
      existing.batchId
    );

    await insertAuditLog({
      studentId: existing.studentId,
      username: actor.username,
      user: `${actor.fullName} (${actor.username})`,
      role: actor.role,
      action: 'DELETE',
      module: 'Examination Cards',
      resource: `exam_card:${id}`,
      status: 'Success',
      details: `Kaarka imtixaanka ${id} (${existing.studentName} - ${existing.studentId}) waxaa tirtiray ${actor.username}. Xogta ardayga lama taaban.`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, id, batchId: existing.batchId, remainingCount });
  }
);

// Catch-all for unknown /api routes (returns JSON 404 instead of HTML)
app.use('/api', async (_req, res) => {
  res.status(404).json({ error: 'API endpoint lama helin.' });
});

// ============================================================
// VITE MIDDLEWARE (DEV) OR STATIC ASSETS (PROD)
// ============================================================
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  await ensureDatabase();

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', async (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Last-resort error handler (database errors from async handlers end up here).
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Machadka Qardho SMS] Request failed:', err);
    if (!res.headersSent) res.status(500).json({ error: 'Cillad server ayaa dhacday. Fadlan isku day mar kale.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Machadka Qardho SMS] Server listening on http://0.0.0.0:${PORT}`);
  });
}

// On Vercel the platform serves the exported app and the CDN serves dist/.
if (process.env.VERCEL) {
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Machadka Qardho SMS] Request failed:', err);
    if (!res.headersSent) res.status(500).json({ error: 'Cillad server ayaa dhacday. Fadlan isku day mar kale.' });
  });
} else {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
