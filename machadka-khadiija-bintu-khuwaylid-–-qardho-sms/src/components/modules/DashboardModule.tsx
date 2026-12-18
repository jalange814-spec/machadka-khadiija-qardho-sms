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

const DonutCard: React.FC<{
  title: string;
  subtitle: string;
  centerValue: string;
  centerLabel: string;
  items: DonutItem[];
  footer?: { label: string; value: string | number };
}> = ({ title, subtitle, centerValue, centerLabel, items, footer }) => {
  const total = items.reduce((s, i) => s + i.value, 0);
  const R = 52;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs p-5 flex flex-col">
      <h3 className="text-[13px] font-bold uppercase tracking-wide text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>

      <div className="flex items-center justify-center py-5">
        <div className="relative w-36 h-36">
          <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
            <circle cx="64" cy="64" r={R} fill="none" strokeWidth="14" className="stroke-slate-100 dark:stroke-slate-800" />
            {total > 0 &&
              items.map((it) => {
                if (it.value <= 0) return null;
                const len = (it.value / total) * C;
                const el = (
                  <circle
                    key={it.label}
                    cx="64"
                    cy="64"
                    r={R}
                    fill="none"
                    stroke={it.color}
                    strokeWidth="14"
                    strokeDasharray={`${len} ${C - len}`}
                    strokeDashoffset={-offset}
                    strokeLinecap={len < C ? 'butt' : 'round'}
                    className="transition-all duration-700"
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
      </div>

      <ul className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
        {items.map((it) => (
          <li key={it.label} className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: it.color }} />
              {it.label}
            </span>
            <span className="font-mono-numbers font-bold text-slate-900 dark:text-slate-100">
              {it.value}
              <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                {total > 0 ? `${Math.round((it.value / total) * 100)}%` : ''}
              </span>
            </span>
          </li>
        ))}
        {footer && (
          <li className="flex items-center justify-between text-xs pt-1.5 mt-1 border-t border-dashed border-slate-200 dark:border-slate-700">
            <span className="text-slate-500 dark:text-slate-400">{footer.label}</span>
            <span className="font-mono-numbers font-bold text-slate-900 dark:text-white">{footer.value}</span>
          </li>
        )}
      </ul>
    </div>
  );
};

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

  const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs';
  const pctColor = (p: number) =>
    p >= 75 ? 'text-emerald-600 dark:text-emerald-400' : p >= 40 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">Dashboard</h1>
          <p className="text-sm text-[#005A51] dark:text-teal-300">
            Ku soo dhawoow, {currentUser?.fullName || settings.institutionName}
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="w-4 h-4 text-[#005A51] dark:text-teal-400" />
            {dateLabel}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-[#005A51] dark:text-teal-400" />
            {timeLabel}
          </span>
        </div>
      </div>

      {/* Quick actions */}
      {actions.length > 0 && (
        <div className={`${card} p-5`}>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 mb-4">
            <Zap className="w-4 h-4 text-amber-500" />
            Hawlgalada Degdegga ah
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
            {actions.map((a) => (
              <button
                key={a.key}
                type="button"
                onClick={a.onClick}
                className={`rounded-xl bg-gradient-to-br ${a.cls} text-white p-4 flex flex-col items-center justify-center text-center gap-1.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all`}
              >
                {a.icon}
                <span className="text-sm font-bold leading-tight">{a.title}</span>
                <span className="text-[11px] text-white/85">{a.sub}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Liiska sharafta */}
      <HonorRoll temporary />

      {/* KPI cards */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${kpis.length >= 5 ? 'xl:grid-cols-5' : 'xl:grid-cols-4'} gap-4`}>
        {kpis.map((k) => (
          <button
            key={k.key}
            type="button"
            onClick={k.onClick}
            className={`text-left rounded-2xl border p-4 flex items-center gap-4 transition-all hover:-translate-y-0.5 hover:shadow-md ${k.ring}`}
          >
            <span className={`w-14 h-14 rounded-xl ${k.tile} text-white flex items-center justify-center shadow-md shrink-0`}>
              {k.icon}
            </span>
            <span className="min-w-0">
              <span className="block text-2xl font-extrabold font-mono-numbers text-slate-900 dark:text-white leading-tight">
                {k.value}
              </span>
              <span className="block text-sm font-bold text-slate-800 dark:text-slate-100">{k.label}</span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">{k.sub}</span>
            </span>
          </button>
        ))}
      </div>

      {/* Charts row */}
      <div ref={analyticsRef} className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        {canMoney && (
          <div className={`${card} p-5 xl:col-span-3`}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-emerald-500" />
                Ururinta Lacagaha <span className="font-normal text-slate-500">(bil walba)</span>
              </h3>
              <select
                value={chartYear}
                onChange={(e) => setChartYear(Number(e.target.value))}
                className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <div className="h-56 flex items-end gap-2 sm:gap-3 border-b border-l border-slate-200 dark:border-slate-700 pl-2 pb-1">
              {monthly.map((v, i) => (
                <div key={i} className="flex-1 h-full flex flex-col justify-end items-center group">
                  <span className="text-[10px] font-mono-numbers text-slate-500 dark:text-slate-400 mb-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    {money(v)}
                  </span>
                  <div
                    className="w-full rounded-t-md bg-gradient-to-t from-emerald-700 to-emerald-400 transition-all"
                    style={{ height: `${Math.max(v > 0 ? 3 : 0, (v / monthlyMax) * 100)}%` }}
                    title={`${MONTHS_SO[i]}: ${money(v)}`}
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-2 sm:gap-3 pl-2 mt-1.5">
              {MONTHS_SO.map((m) => (
                <span key={m} className="flex-1 text-center text-[10px] text-slate-500 dark:text-slate-400">
                  {m}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className={`${card} p-5 ${canMoney ? 'xl:col-span-2' : 'xl:col-span-5'}`}>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 mb-4">
            <GraduationCap className="w-4 h-4 text-sky-500" />
            Ardayda Fasalka
          </h3>
          {byClass.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Weli arday lama diiwaangelin.</p>
          ) : (
            <div className="space-y-2.5" dir="rtl">
              {byClass.map((r, i) => (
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
                  <div className="flex-1 h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${BAR_COLORS[i % BAR_COLORS.length]}`}
                      style={{ width: `${(r.total / byClassMax) * 100}%` }}
                    />
                  </div>
                  <span className="w-7 text-left font-mono-numbers font-bold text-slate-800 dark:text-slate-100">
                    {r.total}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Statistics donuts */}
      <div className={`grid grid-cols-1 md:grid-cols-2 ${canMoney ? 'xl:grid-cols-4' : 'xl:grid-cols-3'} gap-4`}>
        <DonutCard
          title="Jinsiga Ardayda"
          subtitle={`${femaleCount} gabdho · ${activeStudents.length - femaleCount} wiil`}
          centerValue={`${pct(femaleCount, activeStudents.length)}%`}
          centerLabel="Gabdho"
          items={[
            { label: 'Gabdho', value: femaleCount, color: '#EC4899' },
            { label: 'Wiilal', value: activeStudents.length - femaleCount, color: '#3B82F6' },
          ]}
          footer={{ label: 'Wadarta', value: activeStudents.length }}
        />
        <DonutCard
          title="Xaaladda Ardayda"
          subtitle="Inta dhigta iyo inta joogsatay"
          centerValue={String(statusCounts.active)}
          centerLabel="Firfircoon"
          items={[
            { label: 'Firfircoon', value: statusCounts.active, color: '#10B981' },
            { label: 'La hakiyay', value: statusCounts.suspended, color: '#F59E0B' },
            { label: 'Ka baxay', value: statusCounts.left, color: '#EF4444' },
            { label: 'La wareejiyay', value: statusCounts.transferred, color: '#8B5CF6' },
          ]}
        />
        <DonutCard
          title="Xaadirinta Maanta"
          subtitle={attendanceTakenToday ? 'Joogta, maqan iyo fasax' : 'Xaadirinta maanta weli lama qaadin'}
          centerValue={`${pct(attToday.present + attToday.late, attToday.total)}%`}
          centerLabel="Joogta"
          items={[
            { label: 'Joogta', value: attToday.present, color: '#10B981' },
            { label: 'Daahay', value: attToday.late, color: '#F59E0B' },
            { label: 'Maqan', value: attToday.absent, color: '#EF4444' },
            { label: 'Fasax', value: attToday.excused, color: '#0EA5E9' },
          ]}
        />
        {canMoney && (
          <DonutCard
            title="Lacagta Bishan"
            subtitle="Ardayda bixisay iyo kuwa aan bixin"
            centerValue={`${pct(paidActive, activeStudents.length)}%`}
            centerLabel="Bixiyay"
            items={[
              { label: 'Bixiyay', value: paidActive, color: '#10B981' },
              { label: 'Ma bixin', value: activeStudents.length - paidActive, color: '#EF4444' },
            ]}
            footer={{ label: 'La ururiyey', value: money(collectedThisMonth) }}
          />
        )}
      </div>

      {/* Recent payments + notices */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {canMoney && (
          <div className={`${card} overflow-hidden`}>
            <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Banknote className="w-4 h-4 text-emerald-500" />
                Lacag-bixinta Ugu Dambeysay
              </h3>
              <button
                type="button"
                onClick={() => canFees && setActiveModule('fees')}
                className="text-xs font-semibold text-[#005A51] dark:text-teal-400 hover:underline"
              >
                Arag dhammaan
              </button>
            </div>
            {recentPayments.length === 0 ? (
              <p className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400">Weli lacag lama diiwaangelin.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 dark:text-slate-400">
                    <th className="px-5 py-2 font-semibold">Taariikh</th>
                    <th className="px-3 py-2 font-semibold">Ardayga</th>
                    <th className="px-3 py-2 font-semibold">Fasal</th>
                    <th className="px-3 py-2 font-semibold text-right">Lacag</th>
                    <th className="px-5 py-2 font-semibold">Habka</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentPayments.map((p) => {
                    const st = studentById.get(p.studentId);
                    const cl = st ? classById.get(st.classId) : undefined;
                    return (
                      <tr key={p.id}>
                        <td className="px-5 py-2.5 font-mono-numbers text-slate-600 dark:text-slate-300">{p.paymentDate}</td>
                        <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[160px]">
                          {st?.fullName || p.studentId}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300" dir="auto">
                          {cl ? `${cl.name} · ${cl.shift || 'Subax'}` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-numbers font-bold text-emerald-600 dark:text-emerald-400">
                          {money(p.amount)}
                        </td>
                        <td className="px-5 py-2.5 text-slate-600 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                            {p.paymentMethod}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        <div className={`${card} overflow-hidden ${canMoney ? '' : 'xl:col-span-2'}`}>
          <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-500" />
              Ogeysiisyada Ugu Dambeeyay
            </h3>
            <button
              type="button"
              onClick={() => setActiveModule('messaging')}
              className="text-xs font-semibold text-[#005A51] dark:text-teal-400 hover:underline"
            >
              Arag dhammaan
            </button>
          </div>
          {latestNotices.length === 0 ? (
            <p className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400">Ogeysiis ma jiro.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {latestNotices.map((n) => (
                <li key={n.id} className="px-5 py-3 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{n.title}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-numbers">{n.date}</p>
                  </div>
                  <span
                    className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      n.priority === 'Urgent'
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        : n.priority === 'High'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                    }`}
                  >
                    {n.priority === 'Urgent' ? 'Degdeg' : n.priority === 'High' ? 'Muhiim' : 'Caadi'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Teachers */}
      <div className={`${card} overflow-hidden`}>
        <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Presentation className="w-4 h-4 text-violet-500" />
            Macallimiinta
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300">
              {activeTeachers.length}
            </span>
          </h3>
          {canAccessModule(currentRole, 'teachers') && (
            <button
              type="button"
              onClick={() => setActiveModule('teachers')}
              className="text-xs font-semibold text-[#005A51] dark:text-teal-400 hover:underline"
            >
              Arag dhammaan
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
                  className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40"
                >
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0 ${
                      BAR_COLORS[i % BAR_COLORS.length]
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
              className={`${card} w-full px-5 py-3.5 flex items-center justify-between text-left hover:border-[#005A51] transition-colors`}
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
