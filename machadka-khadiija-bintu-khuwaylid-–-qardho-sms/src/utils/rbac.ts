/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { RbacPermissionPolicy, UserRole } from '../types';

export const ROLE_ALLOWED_MODULES: Record<UserRole, string[]> = {
  'Super Admin': [
    'dashboard',
    'students',
    'student_portal',
    'classes',
    'teachers',
    'attendance',
    'exams',
    'exam_cards',
    'fees',
    'finance',
    'hr',
    'timetable',
    'messaging',
    'reports',
    'settings',
    'support',
  ],
  Administrator: [
    'dashboard',
    'students',
    'student_portal',
    'classes',
    'teachers',
    'attendance',
    'exams',
    'exam_cards',
    'fees',
    'finance',
    'hr',
    'timetable',
    'messaging',
    'reports',
    'settings',
    'support',
  ],
  'Academic Manager': [
    'dashboard',
    'students',
    'classes',
    'teachers',
    'attendance',
    'exams',
    'exam_cards',
    'timetable',
    'messaging',
    'reports',
    'support',
  ],
  Accountant: [
    'dashboard',
    'students',
    'fees',
    'finance',
    'hr',
    'messaging',
    'reports',
    'support',
  ],
  // Teachers: their own dashboard, student attendance and entering results. Nothing else.
  Teacher: ['dashboard', 'attendance', 'exams'],
  'HR Manager': [
    'dashboard',
    'teachers',
    'hr',
    'attendance',
    'messaging',
    'support',
  ],
  Receptionist: [
    'dashboard',
    'students',
    'attendance',
    'fees',
    'messaging',
    'support',
  ],
  Institute: [
    'dashboard',
    'classes',
    'teachers',
    'reports',
    'messaging',
    'support',
  ],
  // Students and parents: only the student portal (no help desk, FAQ or messages).
  Student: ['student_portal'],
  Parent: ['student_portal'],
};

/** Rukhsad gaar ah: qof aan doorkiisu lahayn, wuxuu diiwaangelin karaa arday cusub. */
export const STUDENT_CREATE_PERMISSION = 'students:create';

/** Awoodaha uu Super Admin-ku siin karo macallin (ama door kale oo aan lahayn). */
export const GRANTABLE_PERMISSIONS: { id: string; label: string; hint: string }[] = [
  { id: 'students:create', label: 'Diiwaangelin arday cusub', hint: 'Wuxuu ku dari karaa arday (mid mid ama Excel).' },
  { id: 'students:edit', label: 'Wax ka beddel xogta ardayda', hint: 'Magaca, fasalka, waalidka iyo taleefanka. Tirtirid ma leh.' },
  { id: 'students:view_all', label: 'Arag dhammaan ardayda', hint: 'Ardayda fasal kasta, ma aha kuwa fasalladiisa oo kaliya.' },
];
export const STUDENT_GRANTS = GRANTABLE_PERMISSIONS.map((g) => g.id);

export function hasStudentCreatePermission(role: UserRole, userPermissions?: string[]): boolean {
  if (['Super Admin', 'Administrator', 'Academic Manager', 'Receptionist'].includes(role)) return true;
  return Array.isArray(userPermissions) && userPermissions.includes(STUDENT_CREATE_PERMISSION);
}

export function canAccessModule(
  role: UserRole,
  moduleId: string,
  userPermissions?: string[],
  policies?: RbacPermissionPolicy[]
): boolean {
  const perms = Array.isArray(userPermissions) ? userPermissions : [];
  // Dugsiyada: maamulaha platform-ka oo keliya (calaamadda server-ka ayaa bixiya), Super Admin-ka dugsi kasta maya.
  if (moduleId === 'schools') return perms.includes('platform:schools');
  if (role === 'Super Admin') return true;
  // Rukhsado dheeri ah (sida 'students:create') ma beddelaan liiska qaybaha ee doorka.
  // Waa ka reeban tahay xadka adag ee macallinka: Super Admin ayaa si gaar ah u bixiya.
  const extras = perms.filter((p) => p.includes(':'));
  if (moduleId === 'students' && extras.some((p) => STUDENT_GRANTS.includes(p))) return true;
  // Hard limit: no policy or per-user module override can widen a teacher's access.
  if (role === 'Teacher' && !ROLE_ALLOWED_MODULES.Teacher.includes(moduleId)) return false;
  if ((role === 'Student' || role === 'Parent') && !ROLE_ALLOWED_MODULES[role].includes(moduleId)) return false;
  // 'read_only' waa calaamad (eegis kaliya), ma aha qayb: yaysan beddelin liiska qaybaha doorka.
  const moduleOverrides = perms.filter((p) => !p.includes(':') && p !== 'read_only');
  if (moduleOverrides.length > 0) {
    return moduleOverrides.includes(moduleId);
  }
  if (Array.isArray(policies) && policies.length > 0) {
    const policy = policies.find((p) => p.role === role);
    if (policy) {
      return policy.modules.includes(moduleId);
    }
  }
  const allowed = ROLE_ALLOWED_MODULES[role] || [];
  return allowed.includes(moduleId);
}

export function getDefaultModuleForRole(role: UserRole): string {
  if (role === 'Student' || role === 'Parent') {
    return 'student_portal';
  }
  return 'dashboard';
}

export const ROLE_LABELS_SOMALI: Record<UserRole, string> = {
  'Super Admin': 'Maamulaha Guud (Super Admin)',
  Administrator: 'Maamulka Dugsiga (Administrator)',
  'Academic Manager': 'Madaxa Waxbarashada (Academic)',
  Accountant: 'Xisaabiyaha (Accountant)',
  Teacher: 'Macallinka (Teacher)',
  'HR Manager': 'Madaxa Shaqaalaha (HR Manager)',
  Receptionist: 'Soo-dhoweeyaha (Receptionist)',
  Institute: 'Kormeere (Institute View)',
  Student: 'Ardayga (Student)',
  Parent: 'Waalidka (Parent / Guardian)',
};
