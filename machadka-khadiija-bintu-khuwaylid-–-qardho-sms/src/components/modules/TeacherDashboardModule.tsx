/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// The teacher's own dashboard: two big actions (attendance and results) and a
// short summary of today's attendance. Teachers have no other modules.
import React, { useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { CalendarCheck, Award, ArrowRight, CheckCircle2, UserCheck, UserX, AlertTriangle } from 'lucide-react';

const todayIso = () => new Date().toISOString().substring(0, 10);

export const TeacherDashboardModule: React.FC = () => {
  const { currentUser, settings, classes, students, attendance, exams, subjects, navigateToSubmenu } = useApp();

  const today = todayIso();

  const { classCount, takenCount, present, absent } = useMemo(() => {
    const withStudents = new Set(students.filter((s) => s.status === 'Active').map((s) => s.classId));
    const ids = classes.filter((c) => withStudents.has(c.id)).map((c) => c.id);
    const todays = attendance.filter((a) => a.date === today && withStudents.has(a.classId));
    const takenIds = new Set(todays.map((a) => a.classId));
    return {
      classCount: ids.length,
      takenCount: ids.filter((id) => takenIds.has(id)).length,
      present: todays.filter((a) => a.status === 'Present' || a.status === 'Late').length,
      absent: todays.filter((a) => a.status === 'Absent').length,
    };
  }, [classes, students, attendance, today]);

  const openExamCount = useMemo(() => exams.filter((e) => e.status !== 'Archived').length, [exams]);
  const remaining = classCount - takenCount;
  const pct = classCount ? Math.round((takenCount / classCount) * 100) : 0;

  const openAttendance = () => navigateToSubmenu('attendance', 'students', undefined, 'attendance_students');
  const openResults = () => navigateToSubmenu('exams', 'marks_entry', undefined, 'exams_marks_entry');

  const dateLabel = new Date().toLocaleDateString('so-SO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const firstName = (currentUser?.fullName || '').split(' ')[0];

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Greeting */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#004A43] via-[#005A51] to-[#00796B] text-white px-6 py-7 sm:px-8 sm:py-9 shadow-sm">
        <svg viewBox="0 0 200 200" className="absolute -right-10 -top-10 w-56 h-56 opacity-10" aria-hidden="true">
          <path d="M112 30a70 70 0 1 0 0 140 56 56 0 1 1 0-140z" fill="#FCA700" />
          <path d="M146 76l6 13 14 1.5-10.5 9.5 3 14-12.5-7.2-12.5 7.2 3-14L126 90.5l14-1.5z" fill="#FCA700" />
        </svg>
        <p className="relative text-xs font-medium text-teal-100/90">{dateLabel}</p>
        <h2 className="relative mt-2 text-2xl sm:text-3xl font-bold tracking-tight">
          Assalaamu calaykum, Macallin {firstName}
        </h2>
        <p className="relative mt-2 text-sm text-teal-50/80 max-w-xl">{settings.institutionName}</p>
      </section>

      {/* Two main actions */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ActionCard
          onClick={openAttendance}
          icon={CalendarCheck}
          title="Qaado Xaadiriska"
          text={
            classCount === 0
              ? 'Fasal arday leh weli ma jiro.'
              : remaining > 0
                ? `${remaining} fasal ayaa maanta sugaya xaadiris.`
                : 'Dhammaan fasallada maanta waa la xaadiriyay.'
          }
          tone="teal"
        />
        <ActionCard
          onClick={openResults}
          icon={Award}
          title="Geli Natiijada"
          text={
            subjects.length === 0
              ? 'Maaddooyin weli lama diiwaangelin.'
              : openExamCount > 0
                ? `${openExamCount} imtixaan oo furan ayaa diyaar u ah dhibcaha.`
                : 'Imtixaan furan hadda ma jiro.'
          }
          tone="amber"
          warn={subjects.length === 0}
        />
      </section>

      {/* Today */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-2xs">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Maanta</h3>
          <span className="text-xs font-semibold text-[#005A51] dark:text-teal-400 font-mono-numbers">
            {takenCount}/{classCount} fasal
          </span>
        </div>
        <div className="mt-3 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#005A51] to-[#14A38B] transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3">
          <Metric icon={CheckCircle2} label="La xaadiriyay" value={`${pct}%`} className="text-[#005A51] dark:text-teal-400" />
          <Metric icon={UserCheck} label="Joogay" value={present} className="text-emerald-600 dark:text-emerald-400" />
          <Metric icon={UserX} label="Maqan" value={absent} className="text-rose-600 dark:text-rose-400" />
        </div>
      </section>
    </div>
  );
};

const ActionCard: React.FC<{
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  text: string;
  tone: 'teal' | 'amber';
  warn?: boolean;
}> = ({ onClick, icon: Icon, title, text, tone, warn }) => {
  const teal = tone === 'teal';
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group text-left rounded-3xl p-6 border shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
        teal
          ? 'bg-white dark:bg-slate-900 border-teal-100 dark:border-teal-900/60 focus-visible:ring-[#005A51]'
          : 'bg-white dark:bg-slate-900 border-amber-100 dark:border-amber-900/50 focus-visible:ring-amber-400'
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <span
          className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl ${
            teal ? 'bg-[#005A51] text-white' : 'bg-amber-400 text-slate-900'
          }`}
        >
          <Icon className="w-7 h-7" />
        </span>
        <ArrowRight
          className={`w-5 h-5 mt-1 transition-transform duration-200 group-hover:translate-x-1 ${
            teal ? 'text-[#005A51] dark:text-teal-400' : 'text-amber-500'
          }`}
        />
      </div>
      <p className="mt-5 text-lg font-bold text-slate-900 dark:text-slate-100">{title}</p>
      <p className={`mt-1 text-sm flex items-center gap-1.5 ${warn ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>
        {warn && <AlertTriangle className="w-4 h-4 shrink-0" />}
        {text}
      </p>
    </button>
  );
};

const Metric: React.FC<{ icon: React.ComponentType<{ className?: string }>; label: string; value: React.ReactNode; className: string }> = ({
  icon: Icon,
  label,
  value,
  className,
}) => (
  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 px-4 py-3">
    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
      <Icon className={`w-4 h-4 ${className}`} />
      {label}
    </div>
    <p className={`mt-1 text-2xl font-bold font-mono-numbers ${className}`}>{value}</p>
  </div>
);
