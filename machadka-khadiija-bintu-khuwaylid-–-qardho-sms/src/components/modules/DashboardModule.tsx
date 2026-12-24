/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { HonorRoll } from '../HonorRoll';
import { canAccessModule } from '../../utils/rbac';
import {
  Users,
  Coins,
  FileWarning,
  Wallet,
  CalendarCheck,
  GraduationCap,
  BarChart3,
  UserPlus,
  Banknote,
  ClipboardCheck,
  FilePen,
  PlusCircle,
  Bell,
  ArrowUpRight,
  CalendarDays,
  Clock,
  MessageSquare,
  CheckCircle2,
  Zap,
  Presentation,
  Phone,
  Megaphone,
  Moon,
} from 'lucide-react';

const MONTHS_SO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const BAR_COLORS = [
  'bg-emerald-500',
  'bg-amber-400',
  'bg-sky-500',
  'bg-violet-500',
  'bg-orange-400',
  'bg-rose-500',
  'bg-teal-400',
  'bg-blue-400',
  'bg-indigo-400',
  'bg-pink-400',
];

const money = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

type DonutItem = { label: string; value: number; color: string };

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Waxay soo celisaa true kadib render-ka koowaad, si animation-ku (tiirarka, donut) uga bilaabmo 0. */
const useMounted = () => {
  const [m, setM] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setM(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return m;
};

/** Tirada 0 ka bilaabata oo kor u kacda (count-up). */
const CountUp: React.FC<{ value: number; format?: (n: number) => string; duration?: number }> = ({
  value,
  format = (n) => String(Math.round(n)),
  duration = 900,
}) => {
  const [v, setV] = useState(() => (prefersReducedMotion() ? value : 0));
  const from = useRef(prefersReducedMotion() ? value : 0);
  useEffect(() => {
    if (prefersReducedMotion()) {
      setV(value);
      from.current = value;
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / duration);
      const e = 1 - Math.pow(1 - k, 3);
      setV(a + (value - a) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      from.current = value;
    };
  }, [value, duration]);
  return <>{format(v)}</>;
};

const Donut: React.FC<{ items: DonutItem[]; centerValue: string; centerLabel: string }> = ({
  items,
  centerValue,
  centerLabel,
}) => {
  const mounted = useMounted();
  const total = items.reduce((s, i) => s + i.value, 0);
  const R = 52;
  const C = 2 * Math.PI * R;
  const multi = items.filter((x) => x.value > 0).length > 1;
  let offset = 0;
  return (
    <div className="relative w-32 h-32 sm:w-36 sm:h-36 shrink-0">
      <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
        <circle cx="64" cy="64" r={R} fill="none" strokeWidth="14" className="stroke-slate-100 dark:stroke-slate-800" />
        {total > 0 &&
          items.map((it) => {
            if (it.value <= 0) return null;
            const len = (it.value / total) * C;
            const shown = mounted ? Math.max(0, len - (multi ? 2 : 0)) : 0;
            const el = (
              <circle
                key={it.label}
                cx="64"
                cy="64"
                r={R}
                fill="none"
                stroke={it.color}
                strokeWidth="14"
                strokeDasharray={`${shown} ${C - shown}`}
                strokeDashoffset={-offset}
                style={{ transition: 'stroke-dasharray 900ms cubic-bezier(.22,1,.36,1)' }}
              />
            );
            offset += len;
            return el;
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-extrabold font-mono-numbers text-slate-900 dark:text-white">
          {total > 0 ? centerValue : '—'}
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {centerLabel}
        </span>
      </div>
    </div>
  );
};

const Legend: React.FC<{ items: DonutItem[] }> = ({ items }) => {
  const total = items.reduce((s, i) => s + i.value, 0);
  return (
    <ul className="space-y-2 min-w-0 flex-1">
      {items.map((it) => (
        <li key={it.label} className="flex items-center justify-between gap-3 text-xs">
          <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: it.color }} />
            <span className="truncate">{it.label}</span>
          </span>
          <span className="font-mono-numbers font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {it.value}
            <span className="ml-1 text-[10px] font-normal text-slate-400">
              {total > 0 ? `${Math.round((it.value / total) * 100)}%` : ''}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
};

const DonutCard: React.FC<{
  title: string;
  subtitle: string;
  centerValue: string;
  centerLabel: string;
  items: DonutItem[];
  footer?: { label: string; value: string | number };
  className?: string;
  style?: React.CSSProperties;
  action?: React.ReactNode;
}> = ({ title, subtitle, centerValue, centerLabel, items, footer, className = '', style, action }) => (
  <div
    style={style}
    className={`dash-card bg-white dark:bg-slate-900 rounded-[20px] border border-[#E3EDEB] dark:border-slate-800 shadow-[0_6px_18px_rgba(0,64,56,0.06)] p-5 flex flex-col ${className}`}
  >
    <div className="flex items-start justify-between gap-2">
      <div>
        <h3 className="text-[15px] font-bold text-[#0F2A27] dark:text-slate-100">{title}</h3>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
      </div>
      {action}
    </div>
    <div className="flex items-center gap-5 pt-4 my-auto">
      <Donut items={items} centerValue={centerValue} centerLabel={centerLabel} />
      <Legend items={items} />
    </div>
    {footer && (
      <div className="flex items-center justify-between text-xs pt-3 mt-4 border-t border-dashed border-slate-200 dark:border-slate-700">
        <span className="text-slate-500 dark:text-slate-400">{footer.label}</span>
        <span className="font-mono-numbers font-bold text-slate-900 dark:text-white">{footer.value}</span>
      </div>
    )}
  </div>
);

export const DashboardModule: React.FC = () => {
  const {
    students,
    teachers,
    classes,
    attendance,
    payments,
    incomes,
    invoices,
    expenses,
    announcements,
    setActiveModule,
    navigateToSubmenu,
    navigationIntent,
    clearNavigationIntent,
    settings,
    currentRole,
    currentUser,
    tickets,
  } = useApp();

  const analyticsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (navigationIntent?.module === 'dashboard') {
      if (navigationIntent.tab === 'analytics') {
        analyticsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      clearNavigationIntent();
    }
  }, [navigationIntent, clearNavigationIntent]);

  // Live clock
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const canFees = canAccessModule(currentRole, 'fees');
  const canFinance = canAccessModule(currentRole, 'finance');
  const canMoney = canFees || canFinance;

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const monthPrefix = todayStr.substring(0, 7);

  // ---- Core numbers ----
  const enrolled = useMemo(
    () => students.filter((s) => s.status !== 'Withdrawn' && s.status !== 'Dropped' && s.status !== 'Deleted'),
    [students]
  );
  const activeStudents = enrolled.filter((s) => s.status === 'Active');
  const femaleCount = activeStudents.filter((s) => s.gender === 'Female').length;

  const presentToday = useMemo(() => {
    const set = new Set<string>();
    attendance.forEach((a) => {
      if (a.date === todayStr && (a.status === 'Present' || a.status === 'Late')) set.add(a.studentId);
    });
    return set;
  }, [attendance, todayStr]);
  const attendanceTakenToday = attendance.some((a) => a.date === todayStr);

  const paidThisMonth = useMemo(() => {
    const set = new Set<string>();
    payments.forEach((p) => {
      if ((p.paymentDate || '').startsWith(monthPrefix) && p.amount > 0) set.add(p.studentId);
    });
    return set;
  }, [payments, monthPrefix]);

  const collectedThisMonth =
    payments.filter((p) => (p.paymentDate || '').startsWith(monthPrefix)).reduce((s, p) => s + p.amount, 0) +
    incomes.filter((i) => (i.date || '').startsWith(monthPrefix)).reduce((s, i) => s + i.amount, 0);
  const outstanding = invoices.reduce((s, inv) => s + (inv.balance || 0), 0);
  const unpaidInvoices = invoices.filter((i) => i.status !== 'Paid').length;
  const expensesThisMonth = expenses
    .filter((e) => e.status === 'Approved' && (e.date || '').startsWith(monthPrefix))
    .reduce((s, e) => s + e.amount, 0);

  // ---- Per-class statistics ----
  const classStats = useMemo(() => {
    return classes
      .map((c) => {
        const list = activeStudents.filter((s) => s.classId === c.id);
        const total = list.length;
        const female = list.filter((s) => s.gender === 'Female').length;
        const present = list.filter((s) => presentToday.has(s.id)).length;
        const paid = list.filter((s) => paidThisMonth.has(s.id)).length;
        return {
          cls: c,
          shift: c.shift || 'Subax',
          total,
          female,
          male: total - female,
          present,
          presentPct: total ? Math.round((present / total) * 100) : 0,
          paid,
          paidPct: total ? Math.round((paid / total) * 100) : 0,
        };
      })
      .sort((a, b) => {
        const ia = classes.indexOf(a.cls);
        const ib = classes.indexOf(b.cls);
        return ia - ib;
      });
  }, [classes, activeStudents, presentToday, paidThisMonth]);

  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

  const statusCounts = useMemo(() => {
    const visible = students.filter((st) => st.status !== 'Deleted');
    return {
      active: visible.filter((st) => st.status === 'Active').length,
      suspended: visible.filter((st) => st.status === 'Suspended').length,
      left: visible.filter((st) => st.status === 'Withdrawn' || st.status === 'Dropped').length,
      transferred: visible.filter((st) => st.status === 'Transferred' || st.status === 'Alumni').length,
    };
  }, [students]);

  const attToday = useMemo(() => {
    const r = { present: 0, late: 0, absent: 0, excused: 0, total: 0 };
    attendance.forEach((a) => {
      if (a.date !== todayStr) return;
      r.total++;
      if (a.status === 'Present') r.present++;
      else if (a.status === 'Late') r.late++;
      else if (a.status === 'Absent') r.absent++;
      else r.excused++;
    });
    return r;
  }, [attendance, todayStr]);

  const paidActive = activeStudents.filter((st) => paidThisMonth.has(st.id)).length;


  // ---- Monthly fee collection chart ----
  const years = useMemo(() => {
    const ys = new Set<number>([now.getFullYear()]);
    payments.forEach((p) => p.paymentDate && ys.add(Number(p.paymentDate.substring(0, 4))));
    return Array.from(ys).filter(Boolean).sort((a, b) => b - a);
  }, [payments, now]);
  const [chartYear, setChartYear] = useState<number>(now.getFullYear());
  const monthly = useMemo(() => {
    const arr = new Array(12).fill(0);
    payments.forEach((p) => {
      if (!p.paymentDate) return;
      const y = Number(p.paymentDate.substring(0, 4));
      const m = Number(p.paymentDate.substring(5, 7)) - 1;
      if (y === chartYear && m >= 0 && m < 12) arr[m] += p.amount;
    });
    return arr;
  }, [payments, chartYear]);
  const monthlyMax = Math.max(...monthly, 1);

  // ---- Students by class (bar list) ----
  const byClass = [...classStats].filter((r) => r.total > 0).sort((a, b) => b.total - a.total).slice(0, 10);
  const byClassMax = Math.max(...byClass.map((r) => r.total), 1);

  // ---- Recent payments & notices ----
  const studentById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const recentPayments = [...payments]
    .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''))
    .slice(0, 5);
  const latestNotices = [...announcements].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5);

  const dateLabel = now.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  const timeLabel = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  // ---- KPI cards (role scoped) ----
  type Kpi = {
    key: string;
    label: string;
    sub: string;
    value: string;
    icon: React.ReactNode;
    tile: string;
    ring: string;
    onClick?: () => void;
  };
  const kpis: Kpi[] = [
    {
      key: 'students',
      label: 'Ardayda Firfircoon',
      sub: `${femaleCount} gabdho · ${activeStudents.length - femaleCount} wiil`,
      value: String(activeStudents.length),
      icon: <Users className="w-6 h-6" />,
      tile: 'bg-emerald-500',
      ring: 'border-emerald-500/40 bg-emerald-50/60 dark:bg-emerald-950/20',
      onClick: () => canAccessModule(currentRole, 'students') && setActiveModule('students'),
    },
  ];
  const activeTeachers = teachers.filter((t) => t.status !== 'Resigned');
  if (canMoney) {
    kpis.push(
      {
        key: 'teachers-kpi',
        label: 'Macallimiinta',
        sub: `${activeTeachers.filter((t) => t.gender === 'Female').length} macallimad · ${
          activeTeachers.filter((t) => t.gender === 'Male').length
        } macallin`,
        value: String(activeTeachers.length),
        icon: <Presentation className="w-6 h-6" />,
        tile: 'bg-violet-500',
        ring: 'border-violet-500/40 bg-violet-50/60 dark:bg-violet-950/20',
        onClick: () => canAccessModule(currentRole, 'teachers') && setActiveModule('teachers'),
      },
      {
        key: 'collected',
        label: 'Lacagaha La Ururiyey',
        sub: `Bishan · ${paidThisMonth.size} arday ayaa bixiyay`,
        value: money(collectedThisMonth),
        icon: <Coins className="w-6 h-6" />,
        tile: 'bg-amber-400',
        ring: 'border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/20',
        onClick: () => canFees && setActiveModule('fees'),
      },
      {
        key: 'outstanding',
        label: 'Lacagaha Dhiman',
        sub: `${unpaidInvoices} biil oo aan la dhammaystirin`,
        value: money(outstanding),
        icon: <FileWarning className="w-6 h-6" />,
        tile: 'bg-rose-500',
        ring: 'border-rose-500/40 bg-rose-50/60 dark:bg-rose-950/20',
        onClick: () => canFees && setActiveModule('fees'),
      },
      {
        key: 'expenses',
        label: 'Kharashaadka',
        sub: 'Bishan (la ansixiyay)',
        value: money(expensesThisMonth),
        icon: <Wallet className="w-6 h-6" />,
        tile: 'bg-sky-500',
        ring: 'border-sky-500/40 bg-sky-50/60 dark:bg-sky-950/20',
        onClick: () => canFinance && setActiveModule('finance'),
      }
    );
  } else {
    kpis.push(
      {
        key: 'attendance',
        label: 'Xaadirinta Maanta',
        sub: attendanceTakenToday ? `${presentToday.size} arday ayaa jooga` : 'Weli lama qaadin',
        value: `${pct(presentToday.size, activeStudents.length)}%`,
        icon: <CalendarCheck className="w-6 h-6" />,
        tile: 'bg-amber-400',
        ring: 'border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/20',
        onClick: () => canAccessModule(currentRole, 'attendance') && setActiveModule('attendance'),
      },
      {
        key: 'classes',
        label: 'Fasallada',
        sub: 'Subax, Galab iyo Habeen',
        value: String(classes.length),
        icon: <GraduationCap className="w-6 h-6" />,
        tile: 'bg-violet-500',
        ring: 'border-violet-500/40 bg-violet-50/60 dark:bg-violet-950/20',
        onClick: () => canAccessModule(currentRole, 'classes') && setActiveModule('classes'),
      },
      {
        key: 'teachers',
        label: 'Macallimiinta',
        sub: 'Diiwaangashan',
        value: String(teachers.length),
        icon: <Users className="w-6 h-6" />,
        tile: 'bg-sky-500',
        ring: 'border-sky-500/40 bg-sky-50/60 dark:bg-sky-950/20',
        onClick: () => canAccessModule(currentRole, 'teachers') && setActiveModule('teachers'),
      }
    );
  }

  // ---- Quick actions (role scoped) ----
  const actions: { key: string; title: string; sub: string; icon: React.ReactNode; cls: string; onClick: () => void }[] = [];
  if (
    canAccessModule(currentRole, 'students') ||
    (Array.isArray(currentUser?.permissions) && currentUser!.permissions!.includes('students:create'))
  )
    actions.push({
      key: 'add',
      title: 'Diiwaangeli Arday',
      sub: 'Ku dar arday cusub',
      icon: <UserPlus className="w-5 h-5" />,
      cls: 'from-emerald-600 to-emerald-500',
      onClick: () => navigateToSubmenu('students', undefined, 'add_student', 'students_register'),
    });
  if (canFees)
    actions.push({
      key: 'pay',
      title: 'Qaado Lacag',
      sub: 'Diiwaangeli bixinta',
      icon: <Banknote className="w-5 h-5" />,
      cls: 'from-blue-600 to-sky-500',
      onClick: () => setActiveModule('fees'),
    });
  if (canAccessModule(currentRole, 'attendance'))
    actions.push({
      key: 'att',
      title: 'Xaadirin',
      sub: 'Geli xaadirinta maanta',
      icon: <ClipboardCheck className="w-5 h-5" />,
      cls: 'from-amber-500 to-yellow-500',
      onClick: () => setActiveModule('attendance'),
    });
  if (canAccessModule(currentRole, 'exams'))
    actions.push({
      key: 'marks',
      title: 'Geli Natiijo',
      sub: 'Imtixaan / buundo',
      icon: <FilePen className="w-5 h-5" />,
      cls: 'from-violet-600 to-purple-500',
      onClick: () => setActiveModule('exams'),
    });
  if (canFinance)
    actions.push({
      key: 'exp',
      title: 'Ku Dar Kharash',
      sub: 'Diiwaangeli kharash',
      icon: <PlusCircle className="w-5 h-5" />,
      cls: 'from-rose-600 to-red-500',
      onClick: () => setActiveModule('finance'),
    });

  const card =
    'dash-card bg-white dark:bg-slate-900 rounded-[20px] border border-[#E3EDEB] dark:border-slate-800 shadow-[0_6px_18px_rgba(0,64,56,0.06)]';
  const rise = (i: number): React.CSSProperties => ({ animationDelay: `${i * 60}ms` });
  const mounted = useMounted();

  const hour = now.getHours();
  const greeting = hour < 12 ? 'Subax wanaagsan,' : hour < 17 ? 'Galab wanaagsan,' : 'Habeen wanaagsan,';
  const displayName = currentUser?.fullName || settings.institutionName;
  const attPctToday = pct(presentToday.size, activeStudents.length);
  const hijriLabel = (() => {
    try {
      const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).formatToParts(now);
      const g = (t: string) => parts.find((x) => x.type === t)?.value || '';
      const d = g('day');
      return d ? `${d} ${g('month')} ${g('year')} H` : '';
    } catch {
      return '';
    }
  })();
  const MONEY_CARD: Record<string, string> = {
    collected: 'bg-gradient-to-br from-[#0E9F6E] to-[#005A51]',
    outstanding: 'bg-gradient-to-br from-[#F59E0B] to-[#E5484D]',
    expenses: 'bg-gradient-to-br from-[#3B82F6] to-[#6D4AE0]',
  };

  const TINT: Record<string, string> = {
    'bg-emerald-500': 'bg-[#E6F6F4] text-[#005A51] dark:bg-teal-950/60 dark:text-teal-300',
    'bg-violet-500': 'bg-[#EFEAFF] text-[#6D4AE0] dark:bg-violet-950/60 dark:text-violet-300',
    'bg-amber-400': 'bg-[#FFF4DC] text-[#B57400] dark:bg-amber-950/50 dark:text-amber-300',
    'bg-rose-500': 'bg-[#FFECEC] text-[#D92D20] dark:bg-rose-950/50 dark:text-rose-300',
    'bg-sky-500': 'bg-[#E8F1FF] text-[#2563EB] dark:bg-sky-950/50 dark:text-sky-300',
  };
  const renderValue = (v: string) => {
    if (v.startsWith('$')) {
      const n = Number(v.replace(/[$,]/g, ''));
      if (Number.isFinite(n)) return <CountUp value={n} format={(x) => money(Math.round(x))} />;
    }
    if (v.endsWith('%')) {
      const n = Number(v.slice(0, -1));
      if (Number.isFinite(n)) return <CountUp value={n} format={(x) => `${Math.round(x)}%`} />;
    }
    const n = Number(v);
    return Number.isFinite(n) ? <CountUp value={n} /> : <>{v}</>;
  };

  const quick = [
    { mod: 'students', label: 'Ardayda', icon: <Users className="w-5 h-5" />, tint: TINT['bg-emerald-500'] },
    { mod: 'exams', label: 'Natiijada', icon: <FilePen className="w-5 h-5" />, tint: TINT['bg-amber-400'] },
    { mod: 'attendance', label: 'Xaadirinta', icon: <CalendarCheck className="w-5 h-5" />, tint: TINT['bg-violet-500'] },
    { mod: 'fees', label: 'Lacagaha', icon: <Wallet className="w-5 h-5" />, tint: TINT['bg-rose-500'] },
    { mod: 'timetable', label: 'Jadwalka', icon: <Clock className="w-5 h-5" />, tint: TINT['bg-sky-500'] },
    {
      mod: 'reports',
      label: 'Warbixinno',
      icon: <BarChart3 className="w-5 h-5" />,
      tint: 'bg-[#E3F8EE] text-[#0E7A52] dark:bg-emerald-950/50 dark:text-emerald-300',
    },
  ].filter((q) => canAccessModule(currentRole, q.mod as any));

  const heroActions = actions.slice(0, 3);

  return (
    <div className="space-y-5">
      {/* HERO */}
      <section
        className="dash-rise relative overflow-hidden rounded-[24px] bg-[#005A51] text-white px-6 py-6 sm:px-8 sm:py-7"
        style={rise(0)}
      >
        <div className="pointer-events-none absolute -right-16 -top-24 w-72 h-72 rounded-full bg-white/[0.06]" />
        <div className="pointer-events-none absolute right-40 -bottom-28 w-56 h-56 rounded-full bg-[#FCA700]/10" />
        <div className="relative flex items-center gap-6">
          <div className="flex-1 min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-3 text-[12px] font-semibold text-[#A7D7D1]">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4" />
                {dateLabel}
              </span>
              {hijriLabel && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FCA700]/15 px-2.5 py-0.5 text-[#FFD580]">
                  <Moon className="w-3.5 h-3.5" />
                  {hijriLabel}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-4 h-4" />
                {timeLabel}
              </span>
            </div>
            <p className="text-[15px] font-medium text-[#A7D7D1]">{greeting}</p>
            <h1 className="text-2xl sm:text-[32px] leading-tight font-extrabold tracking-tight">
              {displayName}
              <span className="text-[#FCA700]">!</span>
            </h1>
            <p className="text-[13px] sm:text-sm text-[#D3ECE8]">
              {attendanceTakenToday ? `Xaadirinta maanta ${attPctToday}%` : 'Xaadirinta maanta weli lama qaadin'}
              {latestNotices.length > 0 ? ` · ${latestNotices.length} ogeysiis` : ''}
            </p>
            {heroActions.length > 0 && (
              <div className="hidden sm:flex flex-wrap gap-2.5 pt-2">
                {heroActions.map((a, i) => (
                  <button
                    key={a.key}
                    type="button"
                    onClick={a.onClick}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-bold transition-all active:scale-[0.97] ${
                      i === 0
                        ? 'bg-[#FCA700] text-[#00463F] hover:bg-[#FFB524] shadow-sm'
                        : 'bg-white/10 text-white border border-white/25 hover:bg-white/20'
                    }`}
                  >
                    {a.icon}
                    {a.title}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Sawir: buugaag + koofiyad qalin-jabin */}
          <div className="hidden lg:block relative w-[260px] h-[170px] shrink-0 dash-float" aria-hidden="true">
            <div className="absolute left-10 top-2 w-44 h-44 rounded-full bg-white/[0.07]" />
            <div className="absolute left-[30px] bottom-4 w-[180px] h-7 rounded-md bg-[#FCA700]">
              <span className="absolute left-3 top-0 bottom-0 w-2 bg-black/10" />
            </div>
            <div className="absolute left-[44px] bottom-11 w-[156px] h-7 rounded-md bg-[#00897B]">
              <span className="absolute left-3 top-0 bottom-0 w-2 bg-black/10" />
            </div>
            <div className="absolute left-[38px] bottom-[72px] w-[166px] h-7 rounded-md bg-[#E6F6F4]">
              <span className="absolute left-3 top-0 bottom-0 w-2 bg-black/10" />
            </div>
            <GraduationCap className="absolute left-[86px] top-0 w-16 h-16 text-[#FCA700]" strokeWidth={1.8} />
            {settings.academicYear && (
              <span className="absolute right-0 top-3 rounded-full bg-[#FCA700] px-3 py-1 text-[11px] font-bold text-[#00463F]">
                {settings.academicYear}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Telefoonka: badhamada degdegga ah oo goobo ah */}
      {actions.length > 0 && (
        <div className="sm:hidden dash-rise grid grid-cols-4 gap-2" style={rise(1)}>
          {actions.slice(0, 4).map((a, i) => (
            <button
              key={a.key}
              type="button"
              onClick={a.onClick}
              className="flex flex-col items-center gap-1.5 active:scale-95 transition-transform"
            >
              <span
                className={`w-14 h-14 rounded-full flex items-center justify-center shadow-[0_6px_14px_-6px_rgba(0,64,56,0.35)] [&_svg]:w-6 [&_svg]:h-6 ${
                  i === 0
                    ? 'bg-[#FCA700] text-[#00463F]'
                    : 'bg-white dark:bg-slate-900 text-[#005A51] dark:text-teal-300 border border-[#E3EDEB] dark:border-slate-800'
                }`}
              >
                {a.icon}
              </span>
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 text-center leading-tight line-clamp-2">
                {a.title}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* KPI cards */}
      <div
        className={`grid grid-cols-2 ${
          kpis.length >= 5 ? 'lg:grid-cols-3 2xl:grid-cols-5' : 'lg:grid-cols-4'
        } gap-3 sm:gap-4`}
      >
        {kpis.map((k, i) => {
          const mc = MONEY_CARD[k.key];
          return (
          <button
            key={k.key}
            type="button"
            onClick={k.onClick}
            style={rise(i + 1)}
            className={`${
              mc
                ? `dash-card relative overflow-hidden rounded-[20px] ${mc} text-white shadow-[0_10px_24px_rgba(0,64,56,0.18)]`
                : card
            } dash-rise text-left p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 active:scale-[0.98]`}
          >
            {mc && <span className="pointer-events-none absolute -right-8 -top-10 w-28 h-28 rounded-full bg-white/10" />}
            <span
              className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-[14px] flex items-center justify-center shrink-0 ${
                mc ? 'bg-white/20 text-white' : TINT[k.tile] || TINT['bg-emerald-500']
              }`}
            >
              {k.icon}
            </span>
            <span className="relative min-w-0">
              <span
                className={`block text-[12px] font-semibold truncate ${
                  mc ? 'text-white/85' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {k.label}
              </span>
              <span
                className={`block text-[22px] sm:text-2xl font-extrabold font-mono-numbers leading-tight ${
                  mc ? 'text-white' : 'text-[#0F2A27] dark:text-white'
                }`}
              >
                {renderValue(k.value)}
              </span>
              <span
                className={`block text-[11px] font-semibold truncate ${
                  mc ? 'text-white/90' : 'text-[#00897B] dark:text-teal-300'
                }`}
              >
                {k.sub}
              </span>
            </span>
          </button>
          );
        })}
      </div>

      {/* Statistics donuts */}
      <div className={`grid grid-cols-1 md:grid-cols-2 ${canMoney ? 'lg:grid-cols-3' : ''} gap-4`}>
        <DonutCard
          className="dash-rise"
          style={rise(2)}
          title="Jinsiga Ardayda"
          subtitle={`${femaleCount} gabdho · ${activeStudents.length - femaleCount} wiil`}
          centerValue={String(activeStudents.length)}
          centerLabel="Wadarta"
          items={[
            { label: 'Gabdho', value: femaleCount, color: '#005A51' },
            { label: 'Wiilal', value: activeStudents.length - femaleCount, color: '#FCA700' },
          ]}
        />
        <DonutCard
          className="dash-rise"
          style={rise(3)}
          title="Xaaladda Ardayda"
          subtitle="Inta dhigta iyo inta joogsatay"
          centerValue={String(statusCounts.active)}
          centerLabel="Firfircoon"
          items={[
            { label: 'Firfircoon', value: statusCounts.active, color: '#0E9F6E' },
            { label: 'La hakiyay', value: statusCounts.suspended, color: '#FCA700' },
            { label: 'Ka baxay', value: statusCounts.left, color: '#E5484D' },
            { label: 'La wareejiyay', value: statusCounts.transferred, color: '#6D4AE0' },
          ]}
        />
        {canMoney && (
          <DonutCard
            className="dash-rise"
            style={rise(4)}
            title="Lacagta Bishan"
            subtitle="Ardayda bixisay iyo kuwa aan bixin"
            centerValue={`${pct(paidActive, activeStudents.length)}%`}
            centerLabel="Bixiyay"
            items={[
              { label: 'Bixiyay', value: paidActive, color: '#0E9F6E' },
              { label: 'Ma bixin', value: activeStudents.length - paidActive, color: '#E5484D' },
            ]}
            footer={{ label: 'La ururiyey', value: money(collectedThisMonth) }}
          />
        )}
      </div>

      {/* Liiska sharafta */}
      <HonorRoll temporary />

      {/* Charts row */}
      <div ref={analyticsRef} className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {canMoney ? (
          <div className={`${card} dash-rise p-5 xl:col-span-2`} style={rise(6)}>
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-[15px] font-bold text-[#0F2A27] dark:text-slate-100">Ururinta Lacagaha Bil walba</h3>
              <select
                value={chartYear}
                onChange={(e) => setChartYear(Number(e.target.value))}
                aria-label="Sanadka garaafka"
                className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-[#F2F7F6] dark:bg-slate-800 border border-[#E3EDEB] dark:border-slate-700 text-[#005A51] dark:text-teal-300"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-4">
              Wadarta {chartYear}: <strong className="font-mono-numbers">{money(monthly.reduce((a, b) => a + b, 0))}</strong>
            </p>
            <div className="h-56 flex items-end gap-1.5 sm:gap-3">
              {monthly.map((v, i) => {
                const isNow = chartYear === now.getFullYear() && i === now.getMonth();
                return (
                  <div key={i} className="flex-1 h-full flex flex-col justify-end items-center group">
                    <span className="text-[10px] font-mono-numbers text-slate-500 dark:text-slate-400 mb-1 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                      {money(v)}
                    </span>
                    <div
                      className={`w-full max-w-[34px] rounded-t-lg ${
                        isNow ? 'bg-[#005A51] dark:bg-teal-400' : 'bg-[#7FC4BB] dark:bg-teal-700'
                      } group-hover:bg-[#FCA700]`}
                      style={{
                        height: mounted ? `${Math.max(v > 0 ? 3 : 0, (v / monthlyMax) * 100)}%` : '0%',
                        transition: `height 700ms cubic-bezier(.22,1,.36,1) ${i * 45}ms, background-color 200ms`,
                      }}
                      title={`${MONTHS_SO[i]}: ${money(v)}`}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex gap-1.5 sm:gap-3 mt-2">
              {MONTHS_SO.map((m, i) => (
                <span
                  key={m}
                  className={`flex-1 text-center text-[10px] font-semibold ${
                    chartYear === now.getFullYear() && i === now.getMonth()
                      ? 'text-[#005A51] dark:text-teal-300'
                      : 'text-slate-400'
                  }`}
                >
                  {m}
                </span>
              ))}
            </div>
          </div>
        ) : (
          <div className={`${card} dash-rise p-5 xl:col-span-2`} style={rise(6)}>
            <h3 className="text-[15px] font-bold text-[#0F2A27] dark:text-slate-100 mb-4">Ardayda Fasalka</h3>
            <ClassBars rows={byClass} max={byClassMax} mounted={mounted} />
          </div>
        )}

        <DonutCard
          className="dash-rise"
          style={rise(7)}
          title="Xaadirinta Maanta"
          subtitle={attendanceTakenToday ? 'Joogta, daahay, maqan iyo fasax' : 'Xaadirinta maanta weli lama qaadin'}
          centerValue={`${pct(attToday.present + attToday.late, attToday.total)}%`}
          centerLabel="Joogta"
          items={[
            { label: 'Joogta', value: attToday.present, color: '#0E9F6E' },
            { label: 'Daahay', value: attToday.late, color: '#FCA700' },
            { label: 'Maqan', value: attToday.absent, color: '#E5484D' },
            { label: 'Fasax', value: attToday.excused, color: '#3B82F6' },
          ]}
          action={
            canAccessModule(currentRole, 'attendance') ? (
              <button
                type="button"
                onClick={() => setActiveModule('attendance')}
                className="text-xs font-semibold text-[#00897B] dark:text-teal-300 hover:underline shrink-0"
              >
                Faahfaahin
              </button>
            ) : undefined
          }
        />
      </div>

      {/* Recent payments + notices */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {canMoney && (
          <div className={`${card} dash-rise overflow-hidden xl:col-span-2`} style={rise(8)}>
            <div className="px-5 pt-5 pb-3 flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-[#0F2A27] dark:text-slate-100">Lacag-bixintii u Dambeysay</h3>
              <button
                type="button"
                onClick={() => canFees && setActiveModule('fees')}
                className="text-xs font-semibold text-[#00897B] dark:text-teal-300 hover:underline"
              >
                Dhammaan →
              </button>
            </div>
            {recentPayments.length === 0 ? (
              <p className="px-5 pb-6 text-xs text-slate-500 dark:text-slate-400">Weli lacag lama diiwaangelin.</p>
            ) : (
              <>
              {/* Telefoonka: liis fudud */}
              <ul className="sm:hidden px-4 pb-4 space-y-2.5">
                {recentPayments.slice(0, 5).map((p) => {
                  const st = studentById.get(p.studentId);
                  const cl = st ? classById.get(st.classId) : undefined;
                  const nm = st?.fullName || p.studentId;
                  return (
                    <li key={p.id} className="flex items-center gap-3">
                      <span className="w-10 h-10 rounded-2xl bg-[#E6F6F4] dark:bg-teal-950/60 text-[#005A51] dark:text-teal-300 flex items-center justify-center text-[13px] font-extrabold shrink-0">
                        {nm.trim().charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-bold text-slate-900 dark:text-slate-100 truncate">{nm}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate" dir="auto">
                          {cl ? `${cl.name} · ` : ''}
                          {p.paymentMethod} · <span className="font-mono-numbers">{p.paymentDate}</span>
                        </p>
                      </div>
                      <span className="text-[14px] font-extrabold font-mono-numbers text-[#0E9F6E]">+{money(p.amount)}</span>
                    </li>
                  );
                })}
              </ul>
              <div className="hidden sm:block px-3 pb-3 overflow-x-auto">
                <table className="w-full text-xs min-w-[520px]">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 bg-[#F2F7F6] dark:bg-slate-800/60">
                      <th className="px-3 py-2.5 font-bold rounded-l-lg">Ardayga</th>
                      <th className="px-3 py-2.5 font-bold">Fasal</th>
                      <th className="px-3 py-2.5 font-bold text-right">Lacag</th>
                      <th className="px-3 py-2.5 font-bold">Habka</th>
                      <th className="px-3 py-2.5 font-bold rounded-r-lg">Taariikh</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentPayments.map((p) => {
                      const st = studentById.get(p.studentId);
                      const cl = st ? classById.get(st.classId) : undefined;
                      return (
                        <tr key={p.id} className="hover:bg-[#F7FBFA] dark:hover:bg-slate-800/40 transition-colors">
                          <td className="px-3 py-3 font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[170px]">
                            {st?.fullName || p.studentId}
                          </td>
                          <td className="px-3 py-3 text-slate-600 dark:text-slate-300" dir="auto">
                            {cl ? `${cl.name} · ${cl.shift || 'Subax'}` : '—'}
                          </td>
                          <td className="px-3 py-3 text-right font-mono-numbers font-bold text-[#005A51] dark:text-teal-300">
                            {money(p.amount)}
                          </td>
                          <td className="px-3 py-3">
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#E3F8EE] dark:bg-emerald-950/50 px-2.5 py-1 text-[11px] font-bold text-[#0E7A52] dark:text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" />
                              {p.paymentMethod}
                            </span>
                          </td>
                          <td className="px-3 py-3 font-mono-numbers text-slate-500 dark:text-slate-400">{p.paymentDate}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>
        )}

        <div className={`${card} dash-rise p-5 ${canMoney ? '' : 'xl:col-span-3'}`} style={rise(9)}>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[15px] font-bold text-[#0F2A27] dark:text-slate-100">Ogeysiisyada</h3>
            <button
              type="button"
              onClick={() => setActiveModule('messaging')}
              className="text-xs font-semibold text-[#00897B] dark:text-teal-300 hover:underline"
            >
              Dhammaan →
            </button>
          </div>
          {latestNotices.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Ogeysiis ma jiro.</p>
          ) : (
            <ul className="space-y-3.5">
              {latestNotices.map((n) => {
                const tone =
                  n.priority === 'Urgent'
                    ? 'text-[#D92D20] bg-[#FFECEC] dark:bg-rose-950/50'
                    : n.priority === 'High'
                    ? 'text-[#B57400] bg-[#FFF4DC] dark:bg-amber-950/50'
                    : 'text-[#005A51] bg-[#E6F6F4] dark:bg-teal-950/50 dark:text-teal-300';
                return (
                  <li key={n.id} className="flex items-start gap-3">
                    <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tone}`}>
                      <Megaphone className="w-[18px] h-[18px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-bold text-slate-900 dark:text-slate-100 truncate">{n.title}</p>
                      <p className="text-[11px] font-semibold font-mono-numbers text-slate-500 dark:text-slate-400">
                        {n.date}
                        <span className={`ml-2 rounded px-1.5 py-0.5 text-[10px] ${tone}`}>
                          {n.priority === 'Urgent' ? 'Degdeg' : n.priority === 'High' ? 'Muhiim' : 'Caadi'}
                        </span>
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Ardayda fasalka + Quick access */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {canMoney && (
          <div className={`${card} dash-rise p-5 xl:col-span-2`} style={rise(10)}>
            <h3 className="text-[15px] font-bold text-[#0F2A27] dark:text-slate-100 mb-4">Ardayda Fasalka</h3>
            <ClassBars rows={byClass} max={byClassMax} mounted={mounted} />
          </div>
        )}
        {quick.length > 0 && (
          <div className={`${card} dash-rise p-5 ${canMoney ? '' : 'xl:col-span-3'}`} style={rise(11)}>
            <h3 className="text-[15px] font-bold text-[#0F2A27] dark:text-slate-100 mb-4">Quick Access</h3>
            <div className="grid grid-cols-3 gap-3">
              {quick.map((q) => (
                <button
                  key={q.mod}
                  type="button"
                  onClick={() => setActiveModule(q.mod as any)}
                  className="group flex flex-col items-center gap-2 rounded-2xl p-2.5 hover:bg-[#F2F7F6] dark:hover:bg-slate-800/60 transition-colors active:scale-[0.96]"
                >
                  <span
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-transform group-hover:-translate-y-0.5 ${q.tint}`}
                  >
                    {q.icon}
                  </span>
                  <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-200">{q.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Teachers */}
      <div className={`${card} dash-rise overflow-hidden`} style={rise(15)}>
        <div className="px-5 pt-5 pb-1 flex items-center justify-between">
          <h3 className="text-[15px] font-bold text-[#0F2A27] dark:text-slate-100 flex items-center gap-2">
            Macallimiinta
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#EFEAFF] dark:bg-violet-950/60 text-[#6D4AE0] dark:text-violet-300">
              {activeTeachers.length}
            </span>
          </h3>
          {canAccessModule(currentRole, 'teachers') && (
            <button
              type="button"
              onClick={() => setActiveModule('teachers')}
              className="text-xs font-semibold text-[#00897B] dark:text-teal-300 hover:underline"
            >
              Dhammaan →
            </button>
          )}
        </div>
        {activeTeachers.length === 0 ? (
          <p className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400">Weli macallin lama diiwaangelin.</p>
        ) : (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {activeTeachers.map((t, i) => {
              const initials = t.fullName
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase())
                .join('');
              const waqti = (t.specialization || '').replace(/^Waqtiga:\s*/i, '');
              return (
                <div
                  key={t.id}
                  className="flex items-center gap-3 p-3 rounded-2xl border border-[#E3EDEB] dark:border-slate-800 bg-[#F7FBFA] dark:bg-slate-800/40 hover:border-[#7FC4BB] transition-colors"
                >
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                      i % 2 ? 'bg-[#FCA700] text-[#00463F]' : 'bg-[#005A51] text-[#FCA700]'
                    }`}
                  >
                    {initials}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{t.fullName}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{waqti || t.id}</p>
                  </div>
                  {t.phone && (
                    <a
                      href={`tel:${t.phone}`}
                      className="inline-flex items-center gap-1 text-[11px] font-mono-numbers font-semibold text-[#005A51] dark:text-teal-300 shrink-0"
                    >
                      <Phone className="w-3 h-3" />
                      {t.phone}
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Student & parent messages (support tickets) */}
      {canAccessModule(currentRole, 'support') &&
        (() => {
          const open = tickets.filter((t) => t.status !== 'Resolved');
          if (open.length === 0) return null;
          return (
            <button
              type="button"
              onClick={() => setActiveModule('support')}
              className={`${card} w-full px-5 py-3.5 flex items-center justify-between text-left`}
            >
              <span className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <MessageSquare className="w-4 h-4 text-[#005A51] dark:text-teal-400" />
                Fariimaha Ardayda & Waalidiinta
              </span>
              <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                {open.length} furan
              </span>
            </button>
          );
        })()}
    </div>
  );
};

type ClassRow = { cls: { id: string; name: string }; shift: string; total: number };
const CLASS_BAR = ['#005A51', '#FCA700', '#00897B', '#6D4AE0', '#2563EB', '#E5484D', '#7FC4BB', '#B57400', '#0E9F6E', '#9A6BFF'];

const ClassBars: React.FC<{ rows: ClassRow[]; max: number; mounted: boolean }> = ({ rows, max, mounted }) =>
  rows.length === 0 ? (
    <p className="text-xs text-slate-500 dark:text-slate-400">Weli arday lama diiwaangelin.</p>
  ) : (
    <div className="space-y-2.5" dir="rtl">
      {rows.map((r, i) => (
        <div key={r.cls.id} className="flex items-center gap-3 text-xs">
          <span className="w-44 shrink-0 flex items-center gap-1.5 min-w-0">
            <span className="truncate text-[13px] text-slate-800 dark:text-slate-100 font-bold">{r.cls.name}</span>
            <span
              className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded ${
                r.shift === 'Habeen'
                  ? 'bg-slate-800 text-slate-100 dark:bg-slate-700 dark:text-slate-100'
                  : r.shift === 'Galab'
                  ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
              }`}
            >
              {r.shift === 'Habeen' ? 'ليلي' : r.shift === 'Galab' ? 'مسائي' : 'صباحي'}
            </span>
          </span>
          <div className="flex-1 h-3 rounded-full bg-[#F2F7F6] dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full"
              style={{
                width: mounted ? `${(r.total / max) * 100}%` : '0%',
                backgroundColor: CLASS_BAR[i % CLASS_BAR.length],
                transition: `width 800ms cubic-bezier(.22,1,.36,1) ${i * 50}ms`,
              }}
            />
          </div>
          <span className="w-7 text-left font-mono-numbers font-bold text-slate-800 dark:text-slate-100">{r.total}</span>
        </div>
      ))}
    </div>
  );
