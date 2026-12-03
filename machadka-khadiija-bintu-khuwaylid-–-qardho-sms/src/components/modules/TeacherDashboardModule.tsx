/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// The teacher's own dashboard: today's attendance per class and the exams to
// enter results for. Teachers have no other modules.
import React, { useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { CalendarCheck, Award, Users, Layers, CheckCircle2, Clock, AlertTriangle, ChevronRight } from 'lucide-react';

const todayIso = () => new Date().toISOString().substring(0, 10);

export const TeacherDashboardModule: React.FC = () => {
  const { currentUser, settings, classes, students, attendance, exams, marks, subjects, navigateToSubmenu, setFocusedRecordIntent } =
    useApp();

  const today = todayIso();

  const rows = useMemo(() => {
    const activeByClass = new Map<string, number>();
    for (const s of students) {
      if (s.status === 'Active') activeByClass.set(s.classId, (activeByClass.get(s.classId) || 0) + 1);
    }
    return classes
      .map((c) => {
        const todays = attendance.filter((a) => a.classId === c.id && a.date === today);
        return {
          cls: c,
          studentCount: activeByClass.get(c.id) || 0,
          taken: todays.length > 0,
          present: todays.filter((a) => a.status === 'Present' || a.status === 'Late').length,
          absent: todays.filter((a) => a.status === 'Absent').length,
        };
      })
      .filter((r) => r.studentCount > 0)
      .sort((a, b) => Number(a.taken) - Number(b.taken) || a.cls.name.localeCompare(b.cls.name));
  }, [classes, students, attendance, today]);

  const totalStudents = rows.reduce((n, r) => n + r.studentCount, 0);
  const takenCount = rows.filter((r) => r.taken).length;
  const presentToday = rows.reduce((n, r) => n + r.present, 0);
  const absentToday = rows.reduce((n, r) => n + r.absent, 0);

  const openExams = useMemo(
    () =>
      exams
        .filter((e) => e.status !== 'Archived')
        .map((e) => ({ exam: e, entered: marks.filter((m) => m.examId === e.id).length }))
        .sort((a, b) => (b.exam.startDate || '').localeCompare(a.exam.startDate || '')),
    [exams, marks]
  );

  const openAttendance = (classId?: string) => {
    if (classId) setFocusedRecordIntent({ type: 'class', id: classId });
    navigateToSubmenu('attendance', 'students', undefined, 'attendance_students');
  };
  const openResults = (examId?: string) => {
    if (examId) setFocusedRecordIntent({ type: 'exam', id: examId });
    navigateToSubmenu('exams', 'marks_entry', undefined, 'exams_marks_entry');
  };

  const dateLabel = new Date().toLocaleDateString('so-SO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const firstName = (currentUser?.fullName || '').split(' ')[0];

  return (
    <div className="space-y-5">
      {/* Greeting */}
      <div className="bg-gradient-to-br from-[#005A51] to-[#00796B] text-white rounded-2xl p-5 sm:p-6 shadow-sm">
        <p className="text-xs text-teal-100 font-medium">{dateLabel}</p>
        <h2 className="text-lg sm:text-xl font-bold mt-1">Ku soo dhawoow, Macallin {firstName}</h2>
        <p className="text-xs text-teal-50/90 mt-1">
          {settings.institutionName} · Halkan waxaad ka qaadaysaa xaadiriska ardayda, waxaadna ka gelinaysaa natiijada imtixaannada.
        </p>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => openAttendance()}
            className="flex items-center justify-between gap-3 bg-white text-[#005A51] rounded-xl px-4 py-3 font-bold text-sm hover:bg-teal-50 transition-colors"
          >
            <span className="flex items-center gap-2">
              <CalendarCheck className="w-5 h-5" /> Qaado Xaadiriska
            </span>
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => openResults()}
            className="flex items-center justify-between gap-3 bg-amber-400 text-slate-900 rounded-xl px-4 py-3 font-bold text-sm hover:bg-amber-300 transition-colors"
          >
            <span className="flex items-center gap-2">
              <Award className="w-5 h-5" /> Geli Natiijada
            </span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Today's numbers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat icon={Layers} label="Fasallada" value={rows.length} />
        <Stat icon={Users} label="Ardayda" value={totalStudents} />
        <Stat
          icon={CheckCircle2}
          label="Xaadiriska maanta"
          value={`${takenCount}/${rows.length}`}
          hint={takenCount === rows.length && rows.length > 0 ? 'Dhammaan waa la qaaday' : 'fasal ayaa la qaaday'}
        />
        <Stat icon={CalendarCheck} label="Joogay / Maqan" value={`${presentToday} / ${absentToday}`} hint="maanta" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        {/* Classes and today's attendance */}
        <section className="xl:col-span-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
          <header className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Xaadiriska Maanta ee Fasallada</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Fasallada aan weli la xaadirin ayaa kor ku jira.</p>
          </header>
          {rows.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-slate-500">Weli fasal arday leh lama helin.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => (
                <li key={r.cls.id} className="px-5 py-3 flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate" dir="auto">
                      {r.cls.name}
                      {r.cls.shift ? <span className="text-slate-400 font-normal"> · {r.cls.shift}</span> : null}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {r.studentCount} arday
                      {r.taken ? ` · ${r.present} joogay, ${r.absent} maqan` : ''}
                    </p>
                  </div>
                  {r.taken ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-1 rounded-full">
                      <CheckCircle2 className="w-3.5 h-3.5" /> La qaaday
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-2 py-1 rounded-full">
                      <Clock className="w-3.5 h-3.5" /> Lama qaadin
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => openAttendance(r.cls.id)}
                    className="text-xs font-bold text-[#005A51] dark:text-teal-400 hover:underline shrink-0"
                  >
                    {r.taken ? 'Wax ka beddel' : 'Xaadiri'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Exams */}
        <section className="xl:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
          <header className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Imtixaannada · Geli Natiijada</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Dooro imtixaan si aad dhibcaha u geliso.</p>
          </header>
          {subjects.length === 0 && (
            <div className="mx-5 mt-4 flex gap-2 text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 rounded-lg p-3">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Maaddooyin weli lama diiwaangelin. Natiijada lama gelin karo ilaa maamulku maaddooyinka ku daro.</span>
            </div>
          )}
          {openExams.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-slate-500">Imtixaan furan ma jiro.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {openExams.map(({ exam, entered }) => (
                <li key={exam.id} className="px-5 py-3 flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate" dir="auto">{exam.title}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {exam.term} · {entered} dhibcood la geliyay
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openResults(exam.id)}
                    className="text-xs font-bold text-[#005A51] dark:text-teal-400 hover:underline shrink-0"
                  >
                    Geli
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

const Stat: React.FC<{ icon: React.ComponentType<{ className?: string }>; label: string; value: React.ReactNode; hint?: string }> = ({
  icon: Icon,
  label,
  value,
  hint,
}) => (
  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs p-4">
    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
      <Icon className="w-4 h-4 text-[#005A51] dark:text-teal-400" />
      {label}
    </div>
    <p className="mt-1.5 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono-numbers">{value}</p>
    {hint && <p className="text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>}
  </div>
);
