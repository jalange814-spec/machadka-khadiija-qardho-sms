/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, isBcryptHash, verifyPassword } from './auth.ts';
import {
  initialSettings,
  initialClasses,
  initialSubjects,
  initialTeachers,
  initialStudents,
  initialFeeStructures,
  initialInvoices,
  initialPayments,
  initialIncomes,
  initialExpenses,
  initialExams,
  initialMarks,
  initialAttendance,
  initialStaffMembers,
  initialLeaveRequests,
  initialPayroll,
  initialTimetableSlots,
  initialAnnouncements,
  initialSupportTickets,
  initialAuditLogs,
  initialUserAccounts,
} from '../src/data/seedData.ts';
import {
  calculateSixYearExpiry,
  generateMachadStudentUsername,
} from '../src/utils/experience.ts';
import type {
  Student,
  UserAccount,
  UserRole,
  AuditLog,
  SchoolClass,
  Subject,
  Teacher,
  AttendanceRecord,
  Examination,
  ExamMark,
  FeeStructure,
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
  SchoolSettings,
  ExamCardBatch,
  ExamCard,
  RbacPermissionPolicy,
} from '../src/types.ts';

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'machadka.sqlite');

/**
 * Soo celinta database (online): haddii fayl la yiraahdo "restore.sqlite" lagu shubo DATA_DIR,
 * marka server-ku kaco wuxuu noqonayaa database-ka cusub. Kii hore waa la kaydiyaa (backup).
 */
(function restoreDatabaseIfProvided() {
  const restorePath = path.join(DATA_DIR, 'restore.sqlite');
  if (!fs.existsSync(restorePath)) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  if (fs.existsSync(DB_PATH)) fs.renameSync(DB_PATH, path.join(DATA_DIR, `before-restore-${stamp}.sqlite`));
  for (const ext of ['-wal', '-shm']) {
    if (fs.existsSync(DB_PATH + ext)) fs.rmSync(DB_PATH + ext);
  }
  fs.renameSync(restorePath, DB_PATH);
  console.log('[Machadka Qardho SMS] Database-ka waa laga soo celiyay restore.sqlite.');
})();

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    rollNumber TEXT NOT NULL,
    fullName TEXT NOT NULL,
    arabicName TEXT NOT NULL DEFAULT '',
    gender TEXT NOT NULL,
    birthDate TEXT NOT NULL,
    classId TEXT NOT NULL,
    section TEXT NOT NULL,
    shift TEXT NOT NULL DEFAULT 'Subax',
    admissionDate TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Active',
    photoUrl TEXT NOT NULL DEFAULT '',
    bloodGroup TEXT NOT NULL DEFAULT 'O+',
    guardianName TEXT NOT NULL DEFAULT '',
    guardianPhone TEXT NOT NULL DEFAULT '',
    guardianRelation TEXT NOT NULL DEFAULT '',
    guardianAddress TEXT NOT NULL DEFAULT '',
    emergencyContact TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    portalUsername TEXT UNIQUE NOT NULL,
    idCardIssueDate TEXT NOT NULL,
    idCardExpiryDate TEXT NOT NULL,
    idCardStatus TEXT NOT NULL DEFAULT 'Active',
    isDeleted INTEGER NOT NULL DEFAULT 0,
    deletedAt TEXT,
    deletedBy TEXT,
    createdAt TEXT NOT NULL DEFAULT (datetime('now')),
    updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS user_accounts (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    email TEXT NOT NULL,
    passwordHash TEXT NOT NULL,
    fullName TEXT NOT NULL,
    role TEXT NOT NULL,
    photoUrl TEXT,
    linkedTeacherId TEXT,
    linkedStaffId TEXT,
    linkedStudentId TEXT,
    linkedStudentIds TEXT,
    permissions TEXT,
    tokenVersion INTEGER NOT NULL DEFAULT 1,
    lastLoginAt TEXT,
    mustChangePassword INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Active',
    createdAt TEXT NOT NULL DEFAULT (datetime('now')),
    updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    timestamp TEXT NOT NULL,
    studentId TEXT,
    username TEXT,
    user TEXT NOT NULL,
    role TEXT NOT NULL,
    action TEXT NOT NULL,
    module TEXT NOT NULL,
    resource TEXT,
    status TEXT NOT NULL DEFAULT 'Success',
    details TEXT NOT NULL,
    ipAddress TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS kv_store (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS staff_attendance (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    staffId TEXT NOT NULL,
    personName TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT '',
    roleTitle TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Present',
    checkInTime TEXT NOT NULL DEFAULT '',
    checkOutTime TEXT NOT NULL DEFAULT '',
    remarks TEXT NOT NULL DEFAULT '',
    recordedBy TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL DEFAULT (datetime('now')),
    updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_staff_att_date ON staff_attendance(date);
  CREATE INDEX IF NOT EXISTS idx_staff_att_staff ON staff_attendance(staffId);

  CREATE TABLE IF NOT EXISTS exam_card_batches (
    id TEXT PRIMARY KEY,
    academicYear TEXT NOT NULL,
    examId TEXT,
    examTitle TEXT NOT NULL,
    classId TEXT NOT NULL,
    className TEXT NOT NULL,
    section TEXT NOT NULL DEFAULT '',
    shift TEXT NOT NULL DEFAULT 'Subax',
    examDate TEXT NOT NULL,
    instructions TEXT NOT NULL DEFAULT '',
    cardsPerPage INTEGER NOT NULL DEFAULT 8,
    studentCount INTEGER NOT NULL DEFAULT 0,
    cardCount INTEGER NOT NULL DEFAULT 0,
    createdBy TEXT NOT NULL,
    createdByUsername TEXT NOT NULL,
    createdAt TEXT NOT NULL DEFAULT (datetime('now')),
    updatedAt TEXT NOT NULL DEFAULT (datetime('now')),
    status TEXT NOT NULL DEFAULT 'Active',
    isDeleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS exam_cards (
    id TEXT PRIMARY KEY,
    batchId TEXT NOT NULL,
    studentId TEXT NOT NULL,
    rollNumber TEXT NOT NULL,
    studentName TEXT NOT NULL,
    studentArabicName TEXT NOT NULL DEFAULT '',
    photoUrl TEXT NOT NULL DEFAULT '',
    classId TEXT NOT NULL,
    className TEXT NOT NULL,
    section TEXT NOT NULL DEFAULT '',
    shift TEXT NOT NULL DEFAULT 'Subax',
    academicYear TEXT NOT NULL,
    examId TEXT,
    examTitle TEXT NOT NULL,
    examDate TEXT NOT NULL,
    instructions TEXT NOT NULL DEFAULT '',
    seatNumber TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Active',
    isDeleted INTEGER NOT NULL DEFAULT 0,
    deletedAt TEXT,
    deletedBy TEXT,
    createdAt TEXT NOT NULL DEFAULT (datetime('now')),
    updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_exam_cards_batch ON exam_cards(batchId);
  CREATE INDEX IF NOT EXISTS idx_exam_cards_student ON exam_cards(studentId);
  CREATE INDEX IF NOT EXISTS idx_exam_cards_class ON exam_cards(classId);
`);

// Non-destructive column migrations for existing SQLite databases
function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('user_accounts', 'permissions', 'TEXT');
ensureColumn('user_accounts', 'tokenVersion', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('user_accounts', 'lastLoginAt', 'TEXT');

export interface DbUserRow {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: UserRole;
  photoUrl: string | null;
  linkedTeacherId: string | null;
  linkedStaffId: string | null;
  linkedStudentId: string | null;
  linkedStudentIds: string | null;
  permissions: string | null;
  tokenVersion: number;
  lastLoginAt: string | null;
  mustChangePassword: number;
  status: UserAccount['status'];
}

export interface DbStudentRow {
  id: string;
  rollNumber: string;
  fullName: string;
  arabicName: string;
  gender: 'Male' | 'Female';
  birthDate: string;
  classId: string;
  section: string;
  shift: 'Subax' | 'Galab';
  admissionDate: string;
  status: Student['status'];
  photoUrl: string;
  bloodGroup: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation: string;
  guardianAddress: string;
  emergencyContact: string;
  notes: string;
  portalUsername: string;
  idCardIssueDate: string;
  idCardExpiryDate: string;
  idCardStatus: 'Active' | 'Deleted';
  isDeleted: number;
  deletedAt: string | null;
  deletedBy: string | null;
}

export function sanitizeUser(row: DbUserRow): UserAccount {
  let parsedPermissions: string[] | undefined;
  if (row.permissions) {
    try {
      const p = JSON.parse(row.permissions);
      if (Array.isArray(p)) parsedPermissions = p;
    } catch {
      parsedPermissions = undefined;
    }
  }
  let parsedLinkedIds: string[] | undefined;
  if (row.linkedStudentIds) {
    try {
      const arr = JSON.parse(row.linkedStudentIds);
      if (Array.isArray(arr)) parsedLinkedIds = arr;
    } catch {
      parsedLinkedIds = undefined;
    }
  }
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    photoUrl: row.photoUrl || undefined,
    linkedTeacherId: row.linkedTeacherId || undefined,
    linkedStaffId: row.linkedStaffId || undefined,
    linkedStudentId: row.linkedStudentId || undefined,
    linkedStudentIds: parsedLinkedIds,
    permissions: parsedPermissions,
    mustChangePassword: Boolean(row.mustChangePassword),
    lastLoginAt: row.lastLoginAt || undefined,
    status: row.status,
  };
}

export function sanitizeStudent(
  row: DbStudentRow,
  mustChangePassword?: boolean
): Student {
  return {
    id: row.id,
    rollNumber: row.rollNumber,
    fullName: row.fullName,
    arabicName: row.arabicName,
    gender: row.gender,
    birthDate: row.birthDate,
    classId: row.classId,
    section: row.section,
    shift: row.shift,
    admissionDate: row.admissionDate,
    status: row.status,
    photoUrl: row.photoUrl,
    bloodGroup: row.bloodGroup,
    guardianName: row.guardianName,
    guardianPhone: row.guardianPhone,
    guardianRelation: row.guardianRelation,
    guardianAddress: row.guardianAddress,
    emergencyContact: row.emergencyContact,
    notes: row.notes || undefined,
    portalUsername: row.portalUsername,
    mustChangePassword: mustChangePassword,
    idCardIssueDate: row.idCardIssueDate,
    idCardExpiryDate: row.idCardExpiryDate,
    idCardStatus: row.idCardStatus,
    isDeleted: Boolean(row.isDeleted),
    deletedAt: row.deletedAt || undefined,
    deletedBy: row.deletedBy || undefined,
  };
}

export function getKv<T>(key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM kv_store WHERE key = ?').get(key) as { value: string } | undefined;
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export function setKv<T>(key: string, value: T): void {
  db.prepare(`
    INSERT INTO kv_store (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, JSON.stringify(value));
}

export function insertAuditLog(entry: Omit<AuditLog, 'id' | 'timestamp'> & { id?: string; timestamp?: string }): AuditLog {
  const fullEntry: AuditLog = {
    id: entry.id || `LOG-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    timestamp: entry.timestamp || new Date().toISOString().replace('T', ' ').substring(0, 19),
    studentId: entry.studentId,
    username: entry.username,
    user: entry.user,
    role: entry.role,
    action: entry.action,
    module: entry.module,
    resource: entry.resource,
    status: entry.status || 'Success',
    details: entry.details,
    ipAddress: entry.ipAddress || '127.0.0.1',
  };

  db.prepare(`
    INSERT INTO audit_logs (
      id, timestamp, studentId, username, user, role, action, module, resource, status, details, ipAddress
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    fullEntry.id,
    fullEntry.timestamp,
    fullEntry.studentId || null,
    fullEntry.username || null,
    fullEntry.user,
    fullEntry.role,
    fullEntry.action,
    fullEntry.module,
    fullEntry.resource || null,
    fullEntry.status || 'Success',
    fullEntry.details,
    fullEntry.ipAddress
  );

  return fullEntry;
}

export const DEFAULT_RBAC_POLICIES: RbacPermissionPolicy[] = [
  {
    role: 'Super Admin',
    modules: [
      'dashboard', 'students', 'student_portal', 'classes', 'teachers',
      'attendance', 'exams', 'exam_cards', 'fees', 'finance', 'hr',
      'timetable', 'messaging', 'reports', 'settings', 'support',
    ],
    actions: ['read', 'create', 'update', 'delete', 'manage_users', 'manage_permissions'],
    description: 'Maamulaha Guud — Awood buuxda oo nidaamka ah oo ay ku jirto maamulka RBAC iyo abuurista maamulayaasha.',
  },
  {
    role: 'Administrator',
    modules: [
      'dashboard', 'students', 'student_portal', 'classes', 'teachers',
      'attendance', 'exams', 'exam_cards', 'fees', 'finance', 'hr',
      'timetable', 'messaging', 'reports', 'settings', 'support',
    ],
    actions: ['read', 'create', 'update', 'delete', 'manage_users'],
    description: 'Maamulka Dugsiga — Maamulka hawlaha dugsiga, ardayda, macallimiinta iyo akoonnada (marka laga reebo Super Admin iyo RBAC).',
  },
  {
    role: 'Academic Manager',
    modules: ['dashboard', 'students', 'classes', 'teachers', 'attendance', 'exams', 'exam_cards', 'timetable', 'messaging', 'reports', 'support'],
    actions: ['read', 'create', 'update'],
    description: 'Madaxa Waxbarashada — Fasallada, maaddooyinka, imtixaanaadka, kaararka imtixaanka iyo jadwalka.',
  },
  {
    role: 'Accountant',
    modules: ['dashboard', 'students', 'fees', 'finance', 'hr', 'messaging', 'reports', 'support'],
    actions: ['read', 'create', 'update'],
    description: 'Xisaabiyaha — Biilasha, lacag-bixinnada, dakhliga, kharashaadka iyo mushaharka.',
  },
  {
    role: 'HR Manager',
    modules: ['dashboard', 'teachers', 'hr', 'attendance', 'messaging', 'support'],
    actions: ['read', 'create', 'update'],
    description: 'Madaxa Shaqaalaha — Macallimiinta, shaqaalaha, xaadirinta shaqaalaha, fasaxyada iyo mushaharka.',
  },
  {
    role: 'Receptionist',
    modules: ['dashboard', 'students', 'attendance', 'fees', 'messaging', 'support'],
    actions: ['read', 'create', 'update'],
    description: 'Soo-dhoweeyaha — Diiwaangelinta ardayda, xaadirinta iyo qabashada biilasha.',
  },
  {
    role: 'Teacher',
    modules: ['dashboard', 'classes', 'attendance', 'exams', 'timetable', 'hr', 'messaging', 'support'],
    actions: ['read', 'update'],
    description: 'Macallinka — Fasallada u xilsaaran, xaadirinta ardayda, gelinta dhibcaha, jadwalka iyo codsiga fasaxa.',
  },
  {
    role: 'Institute',
    modules: ['dashboard', 'classes', 'teachers', 'reports', 'messaging', 'support'],
    actions: ['read'],
    description: 'Machadka (Institute View) — Kormeerka guud ee machadka, warbixinnada, fasallada iyo macallimiinta (akhris keliya).',
  },
  {
    role: 'Student',
    modules: ['student_portal', 'messaging', 'support'],
    actions: ['read'],
    description: 'Ardayga — Eegista xogtiisa gaarka ah, imtixaanaadka, xaadirinta iyo biilasha (akhris keliya).',
  },
  {
    role: 'Parent',
    modules: ['student_portal', 'messaging', 'support'],
    actions: ['read'],
    description: 'Waalidka — La socodka carruurtiisa diiwaangashan, natiijooyinka, xaadirinta iyo biilasha (akhris keliya).',
  },
];

const STANDARD_ACCOUNTS: Array<{
  id: string;
  username: string;
  email: string;
  password: string;
  fullName: string;
  role: UserRole;
  photoUrl?: string;
}> = [
  {
    id: 'USR-ADMIN-01',
    username: 'admin',
    email: 'admin@machadkakhadiija.edu.so',
    password: process.env.SEED_SUPER_ADMIN_PASS || 'admin',
    fullName: 'Sheekh Maxamed Cali (Super Admin)',
    role: 'Super Admin',
  },
  {
    id: 'USR-MAAMUL-01',
    username: 'maamul',
    email: 'maamul@machadkakhadiija.edu.so',
    password: process.env.SEED_ADMIN_PASS || 'admin',
    fullName: 'Maamule Axmed Jaamac',
    role: 'Administrator',
  },
  {
    id: 'USR-ACAD-01',
    username: 'academic',
    email: 'academic@machadkakhadiija.edu.so',
    password: process.env.SEED_ACADEMIC_PASS || 'admin',
    fullName: 'Ustaad Cabdiraxmaan Faarax',
    role: 'Academic Manager',
  },
  {
    id: 'USR-ACC-01',
    username: 'accountant',
    email: 'accountant@machadkakhadiija.edu.so',
    password: process.env.SEED_ACCOUNTANT_PASS || 'admin',
    fullName: 'Xisaabiye Amina Maxamuud',
    role: 'Accountant',
  },
  {
    id: 'USR-HR-01',
    username: 'hr',
    email: 'hr@machadkakhadiija.edu.so',
    password: process.env.SEED_HR_PASS || 'admin',
    fullName: 'HR Cabdikariin Yuusuf',
    role: 'HR Manager',
  },
  {
    id: 'USR-REC-01',
    username: 'reception',
    email: 'reception@machadkakhadiija.edu.so',
    password: process.env.SEED_RECEPTION_PASS || 'admin',
    fullName: 'Xaliimo Cismaan (Reception)',
    role: 'Receptionist',
  },
  {
    id: 'USR-INST-01',
    username: 'institute',
    email: 'institute@machadkakhadiija.edu.so',
    password: process.env.SEED_INSTITUTE_PASS || 'admin',
    fullName: 'Maamulka Machadka Khadiija (Institute)',
    role: 'Institute',
  },
];

export function syncTeacherUserAccounts(teachersList: Teacher[]): void {
  const defaultTeacherPass = process.env.SEED_TEACHER_PASS || 'admin';
  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO user_accounts (
      id, username, email, passwordHash, fullName, role, photoUrl,
      linkedTeacherId, mustChangePassword, tokenVersion, status
    ) VALUES (?, ?, ?, ?, ?, 'Teacher', ?, ?, 0, 1, ?)
  `);
  const updateMetaStmt = db.prepare(`
    UPDATE user_accounts
    SET fullName = ?, email = ?, photoUrl = COALESCE(?, photoUrl)
    WHERE linkedTeacherId = ? AND role = 'Teacher'
  `);

  for (const t of teachersList) {
    const existing = db
      .prepare("SELECT * FROM user_accounts WHERE linkedTeacherId = ? OR lower(username) = lower(?)")
      .get(t.id, t.id.toLowerCase()) as DbUserRow | undefined;

    if (!existing) {
      const targetStatus: UserAccount['status'] = t.status === 'Resigned' ? 'Deactivated' : 'Active';
      insertStmt.run(
        `USR-${t.id}`,
        t.id.toLowerCase(),
        t.email || `${t.id.toLowerCase()}@machadkakhadiija.edu.so`,
        hashPassword(defaultTeacherPass),
        t.fullName,
        t.photoUrl || null,
        t.id,
        targetStatus
      );
    } else if (existing.role === 'Teacher') {
      updateMetaStmt.run(t.fullName, t.email || existing.email, t.photoUrl || null, t.id);
      if (!isBcryptHash(existing.passwordHash) && verifyPassword(defaultTeacherPass, existing.passwordHash)) {
        db.prepare('UPDATE user_accounts SET passwordHash = ? WHERE id = ?').run(
          hashPassword(defaultTeacherPass),
          existing.id
        );
      }
    }
  }
}

export function syncParentAccountForStudent(stu: {
  id: string;
  rollNumber: string;
  guardianName: string;
  guardianPhone: string;
  status: string;
}): void {
  const cleanPhone = (stu.guardianPhone || '').trim();
  const parUsername = `par-${stu.rollNumber || stu.id}`.toLowerCase();
  const defaultParentPass = process.env.SEED_PARENT_PASS || 'admin';

  const existingByPhoneOrUser = db
    .prepare(
      `SELECT u.* FROM user_accounts u
       WHERE u.role = 'Parent' AND (
         lower(u.username) = lower(?)
         OR (? != '' AND EXISTS (
           SELECT 1 FROM students s
           WHERE s.isDeleted = 0
             AND s.guardianPhone = ?
             AND (s.id = u.linkedStudentId OR u.linkedStudentIds LIKE '%' || s.id || '%')
         ))
       )
       LIMIT 1`
    )
    .get(parUsername, cleanPhone, cleanPhone) as DbUserRow | undefined;

  const activeSiblings = cleanPhone
    ? (db
        .prepare('SELECT id FROM students WHERE isDeleted = 0 AND guardianPhone = ?')
        .all(cleanPhone) as { id: string }[]
      ).map((r) => r.id)
    : [stu.id];

  const mergedIds = Array.from(new Set([...activeSiblings, stu.id]));

  if (existingByPhoneOrUser) {
    let currentIds: string[] = [];
    if (existingByPhoneOrUser.linkedStudentIds) {
      try {
        currentIds = JSON.parse(existingByPhoneOrUser.linkedStudentIds);
      } catch {
        currentIds = [];
      }
    }
    const finalIds = Array.from(new Set([...currentIds, ...mergedIds]));
    db.prepare('UPDATE user_accounts SET linkedStudentIds = ?, linkedStudentId = COALESCE(linkedStudentId, ?) WHERE id = ?').run(
      JSON.stringify(finalIds),
      stu.id,
      existingByPhoneOrUser.id
    );
  } else {
    db.prepare(`
      INSERT OR IGNORE INTO user_accounts (
        id, username, email, passwordHash, fullName, role,
        linkedStudentId, linkedStudentIds, mustChangePassword, tokenVersion, status
      ) VALUES (?, ?, ?, ?, ?, 'Parent', ?, ?, 0, 1, 'Active')
    `).run(
      `USR-PAR-${stu.rollNumber || stu.id}`,
      parUsername,
      `${(stu.rollNumber || stu.id).toLowerCase()}.parent@machadkakhadiija.edu.so`,
      hashPassword(defaultParentPass),
      stu.guardianName || `Waalidka ${stu.rollNumber}`,
      stu.id,
      JSON.stringify(mergedIds)
    );
  }
}

export function ensureStandardizedAccountsAndPolicies(): void {
  // 1. Ensure 6 standardized Admin roles + Institute account exist & use bcrypt
  const insertStdStmt = db.prepare(`
    INSERT INTO user_accounts (
      id, username, email, passwordHash, fullName, role, photoUrl,
      mustChangePassword, tokenVersion, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, 'Active')
  `);

  // Marka xogta dhabta ah la bilaabay (seed_disabled), akoonnada caadiga ah dib looma abuuro
  const standardAccounts = getKv<boolean>('seed_disabled', false) ? [] : STANDARD_ACCOUNTS;
  for (const acc of standardAccounts) {
    const byUsername = db
      .prepare('SELECT * FROM user_accounts WHERE lower(username) = lower(?)')
      .get(acc.username) as DbUserRow | undefined;

    if (!byUsername) {
      const byId = db.prepare('SELECT * FROM user_accounts WHERE id = ?').get(acc.id) as DbUserRow | undefined;
      if (byId) {
        const nextHash = isBcryptHash(byId.passwordHash) ? byId.passwordHash : hashPassword(acc.password);
        db.prepare('UPDATE user_accounts SET username = ?, email = ?, role = ?, passwordHash = ? WHERE id = ?').run(
          acc.username,
          acc.email,
          acc.role,
          nextHash,
          byId.id
        );
      } else {
        insertStdStmt.run(
          acc.id,
          acc.username,
          acc.email,
          hashPassword(acc.password),
          acc.fullName,
          acc.role,
          acc.photoUrl || null
        );
      }
    } else {
      if (!isBcryptHash(byUsername.passwordHash)) {
        db.prepare('UPDATE user_accounts SET passwordHash = ?, role = ?, email = ? WHERE id = ?').run(
          hashPassword(acc.password),
          acc.role,
          acc.email,
          byUsername.id
        );
      } else if (byUsername.role !== acc.role) {
        db.prepare('UPDATE user_accounts SET role = ? WHERE id = ?').run(acc.role, byUsername.id);
      }
    }
  }

  // 2. Sync teacher accounts & upgrade legacy scrypt hashes to bcrypt
  const teachersList = getKv<Teacher[]>('teachers', initialTeachers);
  syncTeacherUserAccounts(teachersList);

  // 3. Ensure active students have bcrypt accounts & grouped parent accounts
  const allStudents = db.prepare('SELECT * FROM students WHERE isDeleted = 0').all() as unknown as DbStudentRow[];
  const defaultStudentPass = process.env.SEED_STUDENT_PASS || 'admin';
  const defaultParentPass = process.env.SEED_PARENT_PASS || 'admin';

  const insertStudentAccStmt = db.prepare(`
    INSERT OR IGNORE INTO user_accounts (
      id, username, email, passwordHash, fullName, role, photoUrl,
      linkedStudentId, mustChangePassword, tokenVersion, status
    ) VALUES (?, ?, ?, ?, ?, 'Student', ?, ?, 0, 1, 'Active')
  `);

  for (const s of allStudents) {
    const uniqueUsername = generateMachadStudentUsername(s.id);
    const stuAcc = db
      .prepare("SELECT * FROM user_accounts WHERE linkedStudentId = ? AND role = 'Student'")
      .get(s.id) as DbUserRow | undefined;

    if (!stuAcc) {
      insertStudentAccStmt.run(
        `USR-${s.id}`,
        uniqueUsername,
        `${s.id.toLowerCase()}@student.machadkakhadiija.edu.so`,
        hashPassword(defaultStudentPass),
        s.fullName,
        s.photoUrl || null,
        s.id
      );
    } else if (!isBcryptHash(stuAcc.passwordHash) && verifyPassword(defaultStudentPass, stuAcc.passwordHash)) {
      db.prepare('UPDATE user_accounts SET passwordHash = ? WHERE id = ?').run(
        hashPassword(defaultStudentPass),
        stuAcc.id
      );
    }

    syncParentAccountForStudent({
      id: s.id,
      rollNumber: s.rollNumber,
      guardianName: s.guardianName,
      guardianPhone: s.guardianPhone,
      status: s.status,
    });
  }

  // Upgrade any remaining scrypt Parent hashes that match defaultParentPass
  const parentRows = db.prepare("SELECT * FROM user_accounts WHERE role = 'Parent'").all() as unknown as DbUserRow[];
  for (const p of parentRows) {
    if (!isBcryptHash(p.passwordHash) && verifyPassword(defaultParentPass, p.passwordHash)) {
      db.prepare('UPDATE user_accounts SET passwordHash = ? WHERE id = ?').run(
        hashPassword(defaultParentPass),
        p.id
      );
    }
  }

  // 4. Ensure RBAC policies KV includes all 10 roles
  const existingPolicies = getKv<RbacPermissionPolicy[] | null>('rbacPolicies', null);
  if (!existingPolicies || !Array.isArray(existingPolicies) || existingPolicies.length === 0) {
    setKv('rbacPolicies', DEFAULT_RBAC_POLICIES);
  } else {
    let changed = false;
    const updated = [...existingPolicies];
    for (const defPolicy of DEFAULT_RBAC_POLICIES) {
      if (!updated.some((p) => p.role === defPolicy.role)) {
        updated.push(defPolicy);
        changed = true;
      }
    }
    if (changed) {
      setKv('rbacPolicies', updated);
    }
  }
}

export function seedDatabaseIfEmpty(): void {
  const seedDisabled = getKv<boolean>('seed_disabled', false);
  const studentCount = (db.prepare('SELECT COUNT(*) as cnt FROM students').get() as { cnt: number }).cnt;
  const userCount = (db.prepare('SELECT COUNT(*) as cnt FROM user_accounts').get() as { cnt: number }).cnt;

  if (studentCount === 0 && !seedDisabled) {
    const insertStudentStmt = db.prepare(`
      INSERT INTO students (
        id, rollNumber, fullName, arabicName, gender, birthDate, classId, section, shift,
        admissionDate, status, photoUrl, bloodGroup, guardianName, guardianPhone,
        guardianRelation, guardianAddress, emergencyContact, notes, portalUsername,
        idCardIssueDate, idCardExpiryDate, idCardStatus, isDeleted
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `);

    for (const s of initialStudents) {
      const issueDate = s.idCardIssueDate || s.admissionDate;
      const expiryDate = s.idCardExpiryDate || calculateSixYearExpiry(issueDate);
      const uniqueUsername = generateMachadStudentUsername(s.id);
      const matchedCls = initialClasses.find((c) => c.id === s.classId);
      insertStudentStmt.run(
        s.id,
        s.rollNumber,
        s.fullName,
        s.arabicName || '',
        s.gender,
        s.birthDate,
        s.classId,
        s.section,
        s.shift || matchedCls?.shift || 'Subax',
        s.admissionDate,
        s.status,
        s.photoUrl,
        s.bloodGroup,
        s.guardianName,
        s.guardianPhone,
        s.guardianRelation,
        s.guardianAddress,
        s.emergencyContact,
        s.notes || '',
        uniqueUsername,
        issueDate,
        expiryDate,
        s.idCardStatus || 'Active'
      );
    }
  }

  // Seed KV collections if absent before syncing accounts
  const kvDefaults: [string, unknown][] = [
    ['settings', initialSettings],
    ['classes', initialClasses],
    ['subjects', initialSubjects],
    ['teachers', initialTeachers],
    ['attendance', initialAttendance],
    ['exams', initialExams],
    ['marks', initialMarks],
    ['feeStructures', initialFeeStructures],
    ['invoices', initialInvoices],
    ['payments', initialPayments],
    ['incomes', initialIncomes],
    ['expenses', initialExpenses],
    ['staff', initialStaffMembers],
    ['leaveRequests', initialLeaveRequests],
    ['payroll', initialPayroll],
    ['timetable', initialTimetableSlots],
    ['announcements', initialAnnouncements],
    ['tickets', initialSupportTickets],
    ['rbacPolicies', DEFAULT_RBAC_POLICIES],
  ];

  for (const [k, v] of kvDefaults) {
    const exists = db.prepare('SELECT 1 FROM kv_store WHERE key = ?').get(k);
    if (!exists) {
      setKv(k, seedDisabled && Array.isArray(v) && k !== 'rbacPolicies' ? [] : v);
    }
  }

  if (userCount === 0 && !seedDisabled) {
    const insertUserStmt = db.prepare(`
      INSERT OR IGNORE INTO user_accounts (
        id, username, email, passwordHash, fullName, role, photoUrl,
        linkedTeacherId, linkedStaffId, linkedStudentId, linkedStudentIds,
        mustChangePassword, tokenVersion, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);

    for (const u of initialUserAccounts) {
      const matchedStd = STANDARD_ACCOUNTS.find((sa) => sa.username === u.username);
      insertUserStmt.run(
        u.id,
        u.username,
        u.email,
        hashPassword(matchedStd?.password || u.password || 'admin'),
        u.fullName,
        u.role,
        u.photoUrl || null,
        u.linkedTeacherId || null,
        u.linkedStaffId || null,
        u.linkedStudentId || null,
        u.linkedStudentIds ? JSON.stringify(u.linkedStudentIds) : null,
        0,
        u.status
      );
    }
  }

  // Run idempotent standardization & bcrypt upgrade on every startup
  ensureStandardizedAccountsAndPolicies();

  const auditCount = (db.prepare('SELECT COUNT(*) as cnt FROM audit_logs').get() as { cnt: number }).cnt;
  if (auditCount === 0 && !seedDisabled) {
    for (const log of initialAuditLogs) {
      insertAuditLog({
        ...log,
        username: log.user,
        status: 'Success',
      });
    }
  }
  const staffAttCount = (db.prepare('SELECT COUNT(*) as cnt FROM staff_attendance').get() as { cnt: number }).cnt;
  if (staffAttCount === 0 && !seedDisabled) {
    const todayDate = new Date().toISOString().substring(0, 10);
    const insertStaffAttStmt = db.prepare(`
      INSERT INTO staff_attendance (
        id, date, staffId, personName, department, roleTitle, status, checkInTime, checkOutTime, remarks, recordedBy
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const stf of initialStaffMembers) {
      insertStaffAttStmt.run(
        `SATT-${todayDate}-${stf.id}`,
        todayDate,
        stf.id,
        stf.fullName,
        stf.department,
        stf.roleTitle,
        'Present',
        '07:15',
        '13:30',
        '',
        'admin'
      );
    }
    for (const tch of initialTeachers) {
      insertStaffAttStmt.run(
        `SATT-${todayDate}-${tch.id}`,
        todayDate,
        tch.id,
        tch.fullName,
        'Teaching',
        'Macallin',
        'Present',
        '07:20',
        '12:30',
        '',
        'admin'
      );
    }
  }
}

export function resetAllToSeed(): void {
  db.exec(`
    DELETE FROM students;
    DELETE FROM user_accounts;
    DELETE FROM audit_logs;
    DELETE FROM kv_store;
    DELETE FROM staff_attendance;
    DELETE FROM exam_cards;
    DELETE FROM exam_card_batches;
  `);
  seedDatabaseIfEmpty();
}

export function getNextStudentSequence(): number {
  const rows = db.prepare('SELECT id FROM students').all() as { id: string }[];
  const maxExisting = rows.reduce((max, row) => {
    const match = row.id.match(/(\d+)$/);
    const n = match ? parseInt(match[1], 10) : 0;
    return n > max ? n : max;
  }, rows.length);
  return maxExisting + 1;
}

export function createStudentWithAccount(
  studentInput: Omit<Student, 'id' | 'portalUsername'> & { portalUsername?: string; portalPassword?: string }
): { student: Student; initialPassword: string } {
  const classes = getKv<SchoolClass[]>('classes', initialClasses);
  const nextNum = getNextStudentSequence();
  const newId = `STU-2026-${String(nextNum).padStart(3, '0')}`;
  const matchedClass = classes.find((c) => c.id === studentInput.classId);
  const issueDate = studentInput.idCardIssueDate || studentInput.admissionDate || new Date().toISOString().substring(0, 10);
  const expiryDate = studentInput.idCardExpiryDate || calculateSixYearExpiry(issueDate);
  const uniqueUsername = generateMachadStudentUsername(newId);
  const initialPassword = 'admin';

  db.prepare(`
    INSERT INTO students (
      id, rollNumber, fullName, arabicName, gender, birthDate, classId, section, shift,
      admissionDate, status, photoUrl, bloodGroup, guardianName, guardianPhone,
      guardianRelation, guardianAddress, emergencyContact, notes, portalUsername,
      idCardIssueDate, idCardExpiryDate, idCardStatus, isDeleted
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(
    newId,
    studentInput.rollNumber || String(nextNum + 100),
    studentInput.fullName,
    studentInput.arabicName || '',
    studentInput.gender || 'Female',
    studentInput.birthDate || '2011-01-01',
    studentInput.classId || classes[0]?.id || 'CLS-1A',
    studentInput.section || matchedClass?.section || 'A',
    studentInput.shift || matchedClass?.shift || 'Subax',
    issueDate,
    studentInput.status === 'Withdrawn' || studentInput.status === 'Dropped' ? 'Withdrawn' : studentInput.status || 'Active',
    studentInput.photoUrl || 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=256&h=256&q=80',
    studentInput.bloodGroup || 'O+',
    studentInput.guardianName || '',
    studentInput.guardianPhone || '',
    studentInput.guardianRelation || 'Aabbe (Father)',
    studentInput.guardianAddress || 'Qardho',
    studentInput.emergencyContact || studentInput.guardianPhone || '',
    studentInput.notes || '',
    uniqueUsername,
    issueDate,
    expiryDate,
    studentInput.idCardStatus || 'Active'
  );

  db.prepare(`
    INSERT INTO user_accounts (
      id, username, email, passwordHash, fullName, role, photoUrl,
      linkedStudentId, mustChangePassword, tokenVersion, status
    ) VALUES (?, ?, ?, ?, ?, 'Student', ?, ?, 1, 1, ?)
  `).run(
    `USR-${newId}`,
    uniqueUsername,
    `${newId.toLowerCase()}@student.machadkakhadiija.edu.so`,
    hashPassword(initialPassword),
    studentInput.fullName,
    studentInput.photoUrl || null,
    newId,
    studentInput.status === 'Suspended' ? 'Suspended' : 'Active'
  );

  // Also create or link a Parent account for this student's guardian
  syncParentAccountForStudent({
    id: newId,
    rollNumber: studentInput.rollNumber || String(nextNum + 100),
    guardianName: studentInput.guardianName || '',
    guardianPhone: studentInput.guardianPhone || '',
    status: studentInput.status || 'Active',
  });

  const row = db.prepare('SELECT * FROM students WHERE id = ?').get(newId) as unknown as DbStudentRow;
  return {
    student: sanitizeStudent(row, true),
    initialPassword,
  };
}

// Re-export type helpers cleanly for server.ts
export type {
  SchoolClass,
  Subject,
  Teacher,
  AttendanceRecord,
  Examination,
  ExamMark,
  FeeStructure,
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
  SchoolSettings,
  ExamCardBatch,
  ExamCard,
  RbacPermissionPolicy,
};

/**
 * Hal mar: tirtir dhammaan xogta tijaabada si xog dhab ah loo geliyo.
 * Waxaa la hayaa: akoonnada 'admin' (Khadar) iyo 'institute', settings-ka iyo RBAC.
 * Ka hor tirtirka waxaa la sameeyaa backup: data/backup-before-wipe-YYYY-MM-DD.sqlite
 */
function wipeAllDataOnce(): void {
  if (getKv<boolean>('data_wipe_2026_12_v1', false)) return;

  const backupPath = path.join(DATA_DIR, `backup-before-wipe-${new Date().toISOString().slice(0, 10)}.sqlite`);
  try {
    if (!fs.existsSync(backupPath)) {
      db.exec(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`);
    }
  } catch (err) {
    console.error('[Machadka Qardho SMS] Backup-ka wuu fashilmay, tirtirka waa la joojiyay:', err);
    return;
  }

  const emptyCollections = [
    'classes', 'subjects', 'teachers', 'attendance', 'exams', 'marks',
    'feeStructures', 'invoices', 'payments', 'incomes', 'expenses', 'staff',
    'leaveRequests', 'payroll', 'timetable', 'announcements', 'tickets',
  ];

  db.exec('BEGIN');
  try {
    db.exec(`
      DELETE FROM exam_cards;
      DELETE FROM exam_card_batches;
      DELETE FROM staff_attendance;
      DELETE FROM audit_logs;
      DELETE FROM students;
    `);
    db.prepare("DELETE FROM user_accounts WHERE lower(username) NOT IN ('admin', 'institute')").run();
    for (const key of emptyCollections) setKv(key, []);
    setKv('seed_disabled', true);
    setKv('data_wipe_2026_12_v1', true);
    db.exec('COMMIT');
    console.log(`[Machadka Qardho SMS] Xogta tijaabada waa la tirtiray. Backup: ${backupPath}`);
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('[Machadka Qardho SMS] Tirtirka wuu fashilmay, waxba lama beddelin:', err);
  }
}
wipeAllDataOnce();

seedDatabaseIfEmpty();

/**
 * Optional one-time admin password reset from environment variables.
 * Set ADMIN_RESET_USERNAME + ADMIN_RESET_PASSWORD (in .env, AI Studio Secrets or Render),
 * start the server once, then REMOVE the variables. The password is hashed and never logged.
 */
function applyAdminPasswordResetFromEnv(): void {
  const username = (process.env.ADMIN_RESET_USERNAME || '').trim();
  const password = process.env.ADMIN_RESET_PASSWORD || '';
  if (!username || !password) return;
  if (password.length < 8) {
    console.warn('[Machadka Qardho SMS] ADMIN_RESET_PASSWORD must be at least 8 characters - reset skipped.');
    return;
  }
  const row = db
    .prepare('SELECT id FROM user_accounts WHERE lower(username) = lower(?)')
    .get(username) as { id: string } | undefined;
  if (!row) {
    console.warn(`[Machadka Qardho SMS] ADMIN_RESET_USERNAME "${username}" not found - reset skipped.`);
    return;
  }
  db.prepare(
    "UPDATE user_accounts SET passwordHash = ?, mustChangePassword = 0, status = 'Active', tokenVersion = tokenVersion + 1 WHERE id = ?"
  ).run(hashPassword(password), row.id);
  console.log(`[Machadka Qardho SMS] Password reset applied for "${username}". Remove ADMIN_RESET_PASSWORD now.`);
}
applyAdminPasswordResetFromEnv();

/**
 * One-time: set EVERY account's password to "admin" (test system).
 * Runs once (flag stored in kv_store). To run it again, delete the
 * kv_store row with key 'credentials_all_admin_v1'.
 */
function applyUniformTestPasswords(): void {
  if (getKv<boolean>('credentials_all_admin_v1', false)) return;
  const hash = hashPassword('admin');
  const result = db
    .prepare("UPDATE user_accounts SET passwordHash = ?, mustChangePassword = 0, tokenVersion = tokenVersion + 1")
    .run(hash);
  setKv('credentials_all_admin_v1', true);
  console.log(`[Machadka Qardho SMS] Password "admin" set for ${result.changes} accounts.`);
}
applyUniformTestPasswords();

/**
 * Hal mar: abuur fasallada Machadka (Xadaano, Fasalka 4aad-8aad, Mustawaha 1aad-6aad),
 * mid kasta laba xilli: Subax (صباحي) iyo Galab (مسائي).
 * Fasal hore u jira (isku magac + xilli) lama labalaabo.
 */
function setupInstituteClassesOnce(): void {
  if (getKv<boolean>('classes_setup_2026_12_v1', false)) return;
  const levels = [
    'الحضانة',
    'الصف الرابع',
    'الصف الخامس',
    'الصف السادس',
    'الصف السابع',
    'الصف الثامن',
    'المستوى الأول الثانوي',
    'المستوى الثاني الثانوي',
    'المستوى الثالث الثانوي',
    'المستوى الرابع الثانوي',
    'المستوى الخامس الثانوي',
    'المستوى السادس الثانوي',
  ];
  const settings = getKv<{ academicYear?: string }>('settings', {});
  const academicYear = settings.academicYear || '2026-2027';
  const existing = getKv<SchoolClass[]>('classes', []);
  const next: SchoolClass[] = [...existing];
  let n = 0;
  levels.forEach((name, i) => {
    (['Subax', 'Galab'] as const).forEach((shift) => {
      const dup = next.some((c) => c.name.trim() === name && (c.shift || 'Subax') === shift);
      if (dup) return;
      next.push({
        id: `CLS-${String(i + 1).padStart(2, '0')}-${shift === 'Subax' ? 'S' : 'G'}`,
        name,
        section: 'A',
        shift,
        roomNumber: '',
        capacity: 40,
        classTeacherId: '',
        academicYear,
      });
      n++;
    });
  });
  setKv('classes', next);
  setKv('classes_setup_2026_12_v1', true);
  console.log(`[Machadka Qardho SMS] ${n} fasal ayaa la abuuray.`);
}
setupInstituteClassesOnce();

/**
 * Hal mar: soo geli ardayda ku jirta data/import-ardayda-2026-12.json
 * (185 arday oo laga keenay CSV-yadii hore). Ardayga isku magac iyo fasal ah lama labalaabo.
 */
function importStudentsFileOnce(): void {
  const FLAG = 'students_import_2026_12_v1';
  if (getKv<boolean>(FLAG, false)) return;
  const file = path.join(DATA_DIR, 'import-ardayda-2026-12.json');
  if (!fs.existsSync(file)) return;

  type ImportRow = {
    className: string;
    shift: 'Subax' | 'Galab';
    fullName: string;
    gender: 'Male' | 'Female';
    guardianName: string;
    guardianPhone: string;
    guardianRelation: string;
    guardianAddress: string;
    notes: string;
  };
  let list: ImportRow[] = [];
  try {
    list = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    console.error('[Machadka Qardho SMS] Faylka ardayda lama akhrin karo:', err);
    return;
  }

  const classes = getKv<SchoolClass[]>('classes', []);
  const today = new Date().toISOString().substring(0, 10);
  let added = 0;
  let skipped = 0;
  const missingClasses = new Set<string>();

  db.exec('BEGIN');
  try {
    for (const s of list) {
      const cls = classes.find((c) => c.name.trim() === s.className && (c.shift || 'Subax') === s.shift);
      if (!cls) {
        missingClasses.add(`${s.className} (${s.shift})`);
        continue;
      }
      const dup = db
        .prepare('SELECT 1 FROM students WHERE isDeleted = 0 AND lower(fullName) = lower(?) AND classId = ?')
        .get(s.fullName, cls.id);
      if (dup) {
        skipped++;
        continue;
      }
      const { student } = createStudentWithAccount({
        rollNumber: '',
        fullName: s.fullName,
        arabicName: '',
        gender: s.gender,
        birthDate: '',
        classId: cls.id,
        section: cls.section,
        shift: cls.shift || s.shift,
        admissionDate: today,
        status: 'Active',
        photoUrl: '',
        bloodGroup: 'O+',
        guardianName: s.guardianName,
        guardianPhone: s.guardianPhone,
        guardianRelation: s.guardianRelation,
        guardianAddress: s.guardianAddress,
        emergencyContact: s.guardianPhone,
        notes: s.notes,
      } as unknown as Parameters<typeof createStudentWithAccount>[0]);
      db.prepare("UPDATE user_accounts SET mustChangePassword = 0 WHERE linkedStudentId = ? AND role = 'Student'").run(
        student.id
      );
      added++;
    }
    if (missingClasses.size === 0) setKv(FLAG, true);
    db.exec('COMMIT');
    console.log(
      `[Machadka Qardho SMS] Ardayda: ${added} la geliyay, ${skipped} hore u jiray.` +
        (missingClasses.size ? ` Fasallo la waayay: ${Array.from(missingClasses).join(', ')}` : '')
    );
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('[Machadka Qardho SMS] Soo gelinta ardayda way fashilantay, waxba lama beddelin:', err);
  }
}
importStudentsFileOnce();

/**
 * Hal mar: Mustawaha 4aad (المستوى الرابع الثانوي) waa Galab, ma aha Subax.
 * Haddii ardaydaas hore loogu geliyay fasalka Subax, u wareeji fasalka Galab.
 */
function fixMustawaha4ShiftOnce(): void {
  const FLAG = 'fix_mustawaha4_galab_v1';
  if (getKv<boolean>(FLAG, false)) return;
  const file = path.join(DATA_DIR, 'import-ardayda-2026-12.json');
  if (!fs.existsSync(file)) return;
  const LEVEL = 'المستوى الرابع الثانوي';
  const classes = getKv<SchoolClass[]>('classes', []);
  const subax = classes.find((c) => c.name.trim() === LEVEL && (c.shift || 'Subax') === 'Subax');
  const galab = classes.find((c) => c.name.trim() === LEVEL && c.shift === 'Galab');
  if (!subax || !galab) return;
  const names = (JSON.parse(fs.readFileSync(file, 'utf8')) as { className: string; fullName: string }[])
    .filter((s) => s.className === LEVEL)
    .map((s) => s.fullName.toLowerCase());
  const stmt = db.prepare(
    "UPDATE students SET classId = ?, section = ?, shift = 'Galab', updatedAt = datetime('now') WHERE isDeleted = 0 AND classId = ? AND lower(fullName) = ?"
  );
  let moved = 0;
  for (const n of names) moved += Number(stmt.run(galab.id, galab.section, subax.id, n).changes || 0);
  setKv(FLAG, true);
  if (moved) console.log(`[Machadka Qardho SMS] ${moved} arday oo Mustawaha 4aad ah ayaa loo wareejiyay Galab.`);
}
fixMustawaha4ShiftOnce();

/**
 * Hal mar: geli macallimiinta Machadka (Macalimiinta_xogtooda.docx) iyo akoonka Maamulaha.
 * Macallin kasta wuxuu helayaa akoon (username tch-XX, password admin) via syncTeacherUserAccounts.
 */
function importTeachersOnce(): void {
  const FLAG = 'teachers_import_2026_12_v1';
  if (getKv<boolean>(FLAG, false)) return;

  const newTeachers: Array<{ fullName: string; phone: string; gender: 'Male' | 'Female'; shift: string }> = [
    { fullName: 'Xamdi Maxamed Siciid', phone: '907613596', gender: 'Female', shift: 'Labada gelin (Subax & Galab)' },
    { fullName: 'Saynab C/laahi Omar', phone: '907768873', gender: 'Female', shift: 'Gelinka hore (Subax)' },
    { fullName: 'Umul Khayr Sheikh Xasan', phone: '907355288', gender: 'Female', shift: 'Gelinka dambe (Galab)' },
    { fullName: 'Maxamed Abdirashiid Suldaan', phone: '907712179', gender: 'Male', shift: 'Gelinka hore (Subax)' },
    { fullName: 'Siciid Khalif Boos', phone: '907773396', gender: 'Male', shift: 'Gelinka dambe (Galab)' },
    { fullName: 'Caynaanshe Siciid Darwiish', phone: '907814768', gender: 'Female', shift: 'Gelinka hore (Subax)' },
  ];

  const teachersList = getKv<Teacher[]>('teachers', []);
  let maxNum = teachersList.reduce((max, t) => {
    const m = /^TCH-(\d+)$/i.exec(t.id);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);
  const today = new Date().toISOString().substring(0, 10);
  let added = 0;
  for (const t of newTeachers) {
    if (teachersList.some((x) => x.fullName.trim().toLowerCase() === t.fullName.toLowerCase())) continue;
    maxNum++;
    const id = `TCH-${String(maxNum).padStart(2, '0')}`;
    teachersList.push({
      id,
      fullName: t.fullName,
      arabicName: '',
      gender: t.gender,
      phone: t.phone,
      email: `${id.toLowerCase()}@machadkakhadiija.edu.so`,
      specialization: `Waqtiga: ${t.shift}`,
      qualification: '',
      joiningDate: today,
      status: 'Active',
      monthlySalary: 0,
      weeklyHours: 0,
    } as Teacher);
    added++;
  }
  setKv('teachers', teachersList);
  syncTeacherUserAccounts(teachersList);
  db.prepare("UPDATE user_accounts SET mustChangePassword = 0 WHERE role = 'Teacher'").run();

  // Maamulaha: Axmed Khalif Ceegaag (Administrator)
  const hasAxmed = db.prepare("SELECT 1 FROM user_accounts WHERE lower(username) = 'axmed'").get();
  if (!hasAxmed) {
    db.prepare(`
      INSERT INTO user_accounts (
        id, username, email, passwordHash, fullName, role, mustChangePassword, tokenVersion, status
      ) VALUES (?, 'axmed', ?, ?, ?, 'Administrator', 0, 1, 'Active')
    `).run('USR-ADM-AXMED', 'axmed@machadkakhadiija.edu.so', hashPassword('admin'), 'Axmed Khalif Ceegaag');
  }

  setKv(FLAG, true);
  console.log(`[Machadka Qardho SMS] ${added} macallin ayaa la geliyay; akoonka Maamulaha (axmed) waa diyaar.`);
}
importTeachersOnce();
