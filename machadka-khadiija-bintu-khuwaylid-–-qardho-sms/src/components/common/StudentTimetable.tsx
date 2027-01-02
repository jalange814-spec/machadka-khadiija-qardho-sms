/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { CalendarDays } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useNow } from './PortalGreeting';
import { lessonState, time12 } from '../../utils/lessonTime';

const DAYS = ['Sabti', 'Axad', 'Isniin', 'Talaado', 'Arbaco', 'Khamiis'] as const;
const DAY_AR: Record<string, string> = {
  Sabti: 'السبت',
  Axad: 'الأحد',
  Isniin: 'الاثنين',
  Talaado: 'الثلاثاء',
  Arbaco: 'الأربعاء',
  Khamiis: 'الخميس',
};
const BY_JS_DAY = ['Axad', 'Isniin', 'Talaado', 'Arbaco', 'Khamiis', 'Jimce', 'Sabti'];

/** Jadwalka fasalka ardayga: daawasho oo keliya. `todayOnly` = kaarka bogga hore. */
export const StudentTimetable: React.FC<{ classId: string; todayOnly?: boolean; onOpenWeek?: () => void }> = ({
  classId,
  todayOnly,
  onOpenWeek,
}) => {
  const { timetable, subjects, teachers } = useApp();
  const now = useNow(30_000);
  const today = BY_JS_DAY[now.getDay()];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const slots = useMemo(
    () => timetable.filter((t) => t.classId === classId).sort((a, b) => a.period - b.period),
    [timetable, classId]
  );
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const teacherById = useMemo(() => new Map(teachers.map((t) => [t.id, t.fullName])), [teachers]);

  if (slots.length === 0) {
    return todayOnly ? null : <p className="text-slate-500 dark:text-slate-400">Fasalkaaga weli jadwal looma gelin.</p>;
  }

  const days = todayOnly ? [today] : DAYS.filter((d) => slots.some((s) => s.day === d));

  return (
    <div className={todayOnly ? '' : 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'}>
      {days.map((d) => {
        const list = slots.filter((s) => s.day === d);
        const isToday = d === today;
        return (
          <section
            key={d}
            aria-label={`Jadwalka ${d}`}
            className={`rounded-[20px] border p-4 bg-white dark:bg-slate-900 ${
              isToday ? 'border-[#005A51] dark:border-teal-600 ring-1 ring-[#005A51] dark:ring-teal-600' : 'border-[#E3EDEB] dark:border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <h4 className="text-[15px] font-extrabold text-[#0F2A27] dark:text-slate-100">
                {todayOnly ? 'Casharada Maanta' : d}{' '}
                <span className="text-[12px] font-semibold text-slate-500 dark:text-slate-400">{todayOnly ? d : DAY_AR[d]}</span>
              </h4>
              {todayOnly && onOpenWeek ? (
                <button
                  type="button"
                  onClick={onOpenWeek}
                  className="inline-flex items-center gap-1 text-[12px] font-bold px-3 py-2 rounded-xl bg-[#E6F6F4] text-[#005A51] dark:bg-teal-950/60 dark:text-teal-300"
                >
                  <CalendarDays className="w-4 h-4" /> Toddobaadka
                </button>
              ) : (
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                    isToday ? 'bg-[#FCA700] text-[#00463F]' : 'bg-[#E6F6F4] text-[#005A51] dark:bg-teal-950/60 dark:text-teal-300'
                  }`}
                >
                  {isToday ? 'Maanta · ' : ''}
                  {list.length} cashar
                </span>
              )}
            </div>
            {list.length === 0 ? (
              <p className="text-[13px] text-slate-500 dark:text-slate-400">
                {d === 'Jimce' ? 'Maanta waa Jimce, cashar ma jiro.' : 'Maanta cashar ma jiro.'}
              </p>
            ) : (
              <ul className="space-y-2">
                {list.map((s) => {
                  const sub = subjectById.get(s.subjectId);
                  const who = teacherById.get(s.teacherId) || s.teacherName || '';
                  const live = isToday && lessonState(s.timeRange, nowMin) === 'now';
                  return (
                    <li
                      key={s.id}
                      className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 ${live ? 'bg-[#005A51]' : 'bg-[#F7FBFA] dark:bg-slate-800/50'}`}
                    >
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center text-[13px] font-extrabold shrink-0 ${
                          live ? 'bg-[#FCA700] text-[#00463F]' : 'bg-[#E6F6F4] text-[#005A51] dark:bg-teal-950/60 dark:text-teal-300'
                        }`}
                      >
                        {s.period}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={`text-[14px] font-bold truncate ${live ? 'text-white' : 'text-slate-900 dark:text-slate-100'}`}>
                          {sub?.nameSomali || sub?.nameArabic || 'Maado'}
                          {sub?.nameArabic && sub.nameArabic !== sub.nameSomali && (
                            <span className={`ml-1.5 text-[12px] font-semibold ${live ? 'text-[#A7D7D1]' : 'text-slate-500 dark:text-slate-400'}`} dir="rtl">
                              {sub.nameArabic}
                            </span>
                          )}
                        </p>
                        {who && (
                          <p className={`text-[12px] truncate ${live ? 'text-[#A7D7D1]' : 'text-slate-500 dark:text-slate-400'}`}>{who}</p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`block text-[11px] font-bold font-mono-numbers ${live ? 'text-white' : 'text-[#005A51] dark:text-teal-300'}`}>
                          {time12(s.timeRange)}
                        </span>
                        {live && <span className="text-[10px] font-bold text-[#FCA700]">Hadda socda</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
};
