/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { AttendanceRecord, AttendanceStatus, SchoolClass, Student } from '../../types';
import { downloadCSV } from '../../utils/exportCsv';
import { useApp } from '../../context/AppContext';
import { CalendarRange, Download, Search, Users, CalendarDays, ChevronDown, ChevronUp } from 'lucide-react';

type Props = {
  classes: SchoolClass[];
  students: Student[];
  attendance: AttendanceRecord[];
};

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  Present: 'Jooga',
  Absent: 'Maqan',
  Late: 'Daahay',
  Excused: 'Fasax',
};

const STATUS_STYLE: Record<AttendanceStatus, string> = {
  Present: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
  Absent: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
  Late: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
  Excused: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900',
};

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().substring(0, 10);
}

function prettyDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Taariikhda maqnaanshaha: ardayda maqnaa, daahay ama fasax qaatay
 * maalmihii hore, arday kasta ama maalin kasta.
 */
export const AbsenceHistoryPanel: React.FC<Props> = ({ classes, students, attendance }) => {
  const { subjects } = useApp();
  const subLabel = (r: AttendanceRecord) => {
    if (!r.subjectId) return '';
    const sub = subjects.find((x) => x.id === r.subjectId);
    return ` · ${sub?.nameSomali || sub?.nameArabic || r.subjectId}`;
  };
  const [fromDate, setFromDate] = useState(isoDaysAgo(30));
  const [toDate, setToDate] = useState(new Date().toISOString().substring(0, 10));
  const [classId, setClassId] = useState<string>('all');
  const [statuses, setStatuses] = useState<AttendanceStatus[]>(['Absent']);
  const [view, setView] = useState<'student' | 'day'>('student');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const allowedClassIds = useMemo(() => new Set(classes.map((c) => c.id)), [classes]);

  const records = useMemo(() => {
    const q = search.trim().toLowerCase();
    return attendance.filter((r) => {
      if (!statuses.includes(r.status)) return false;
      if (r.date < fromDate || r.date > toDate) return false;
      if (!allowedClassIds.has(r.classId)) return false;
      if (classId !== 'all' && r.classId !== classId) return false;
      if (q) {
        const s = studentMap.get(r.studentId);
        const hay = `${s?.fullName || ''} ${s?.id || r.studentId} ${s?.rollNumber || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [attendance, statuses, fromDate, toDate, allowedClassIds, classId, search, studentMap]);

  const recordedDays = useMemo(() => {
    const days = new Set<string>();
    for (const r of attendance) {
      if (r.date < fromDate || r.date > toDate) continue;
      if (!allowedClassIds.has(r.classId)) continue;
      if (classId !== 'all' && r.classId !== classId) continue;
      days.add(r.date);
    }
    return days.size;
  }, [attendance, fromDate, toDate, allowedClassIds, classId]);

  const byStudent = useMemo(() => {
    const map = new Map<string, { studentId: string; classId: string; items: AttendanceRecord[] }>();
    for (const r of records) {
      const cur = map.get(r.studentId) || { studentId: r.studentId, classId: r.classId, items: [] };
      cur.items.push(r);
      map.set(r.studentId, cur);
    }
    return Array.from(map.values())
      .map((g) => ({ ...g, items: g.items.sort((a, b) => b.date.localeCompare(a.date)) }))
      .sort((a, b) => b.items.length - a.items.length);
  }, [records]);

  const byDay = useMemo(() => {
    const map = new Map<string, AttendanceRecord[]>();
    for (const r of records) {
      const list = map.get(r.date) || [];
      list.push(r);
      map.set(r.date, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [records]);

  const countOf = (items: AttendanceRecord[], st: AttendanceStatus) => items.filter((i) => i.status === st).length;

  const toggleStatus = (st: AttendanceStatus) =>
    setStatuses((prev) => (prev.includes(st) ? (prev.length > 1 ? prev.filter((x) => x !== st) : prev) : [...prev, st]));

  const className = (id: string) => {
    const c = classMap.get(id);
    return c ? `${c.name} (${c.section})${c.shift ? ` · ${c.shift}` : ''}` : id;
  };

  const exportCsv = () => {
    if (view === 'student') {
      downloadCSV(
        `maqnaanshaha-ardayda_${fromDate}_${toDate}.csv`,
        ['Ardayga', 'ID', 'Fasalka', 'Maqan', 'Daahay', 'Fasax', 'Maalmaha'],
        byStudent.map((g) => {
          const s = studentMap.get(g.studentId);
          return [
            s?.fullName || g.studentId,
            g.studentId,
            className(g.classId),
            countOf(g.items, 'Absent'),
            countOf(g.items, 'Late'),
            countOf(g.items, 'Excused'),
            g.items.map((i) => `${i.date} ${STATUS_LABEL[i.status]}${subLabel(i)}${i.remarks ? ` (${i.remarks})` : ''}`).join(' | '),
          ];
        })
      );
    } else {
      downloadCSV(
        `maqnaanshaha-maalin-kasta_${fromDate}_${toDate}.csv`,
        ['Taariikhda', 'Ardayga', 'ID', 'Fasalka', 'Xaaladda', 'Sababta'],
        byDay.flatMap(([date, list]) =>
          list.map((r) => [date, studentMap.get(r.studentId)?.fullName || r.studentId, r.studentId, className(r.classId), STATUS_LABEL[r.status] + subLabel(r), r.remarks || ''])
        )
      );
    }
  };

  const totalAbsent = records.filter((r) => r.status === 'Absent').length;

  return (
    <div className="space-y-4 text-xs">
      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="space-y-1">
            <span className="block font-semibold text-slate-600 dark:text-slate-300">Laga bilaabo:</span>
            <input
              type="date"
              value={fromDate}
              max={toDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="space-y-1">
            <span className="block font-semibold text-slate-600 dark:text-slate-300">Ilaa:</span>
            <input
              type="date"
              value={toDate}
              min={fromDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="space-y-1">
            <span className="block font-semibold text-slate-600 dark:text-slate-300">Fasalka:</span>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              <option value="all">Dhammaan fasallada</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {className(c.id)}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="block font-semibold text-slate-600 dark:text-slate-300">Raadi arday:</span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Magac, ID ama roll"
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[7, 30, 90].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  setFromDate(isoDaysAgo(n));
                  setToDate(new Date().toISOString().substring(0, 10));
                }}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {n} maalmood ee u dambeeyay
              </button>
            ))}
            <span className="mx-1 text-slate-300">|</span>
            {(['Absent', 'Late', 'Excused'] as AttendanceStatus[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => toggleStatus(st)}
                className={`px-2.5 py-1 rounded-md border font-semibold ${
                  statuses.includes(st) ? STATUS_STYLE[st] : 'border-slate-200 dark:border-slate-700 text-slate-400'
                }`}
              >
                {STATUS_LABEL[st]}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <div className="flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg font-semibold">
              <button
                type="button"
                onClick={() => setView('student')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md ${
                  view === 'student' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs' : 'text-slate-500'
                }`}
              >
                <Users className="w-3.5 h-3.5" /> Arday kasta
              </button>
              <button
                type="button"
                onClick={() => setView('day')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md ${
                  view === 'day' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs' : 'text-slate-500'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" /> Maalin kasta
              </button>
            </div>
            <button
              type="button"
              onClick={exportCsv}
              disabled={records.length === 0}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-bold text-white bg-[#005A51] hover:bg-[#004841] disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" /> Excel (CSV)
            </button>
          </div>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
          <div className="text-[10px] font-semibold text-slate-500 uppercase">Maalmaha la qoray</div>
          <div className="text-xl font-bold text-slate-900 dark:text-slate-100 font-mono-numbers">{recordedDays}</div>
        </div>
        <div className="bg-rose-50 dark:bg-rose-950/30 rounded-xl border border-rose-200 dark:border-rose-900 p-3">
          <div className="text-[10px] font-semibold text-rose-600 uppercase">Maqnaansho (wadar)</div>
          <div className="text-xl font-bold text-rose-700 dark:text-rose-300 font-mono-numbers">{totalAbsent}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
          <div className="text-[10px] font-semibold text-slate-500 uppercase">Ardayda ay khusayso</div>
          <div className="text-xl font-bold text-slate-900 dark:text-slate-100 font-mono-numbers">{byStudent.length}</div>
        </div>
        <div className="bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-900 p-3">
          <div className="text-[10px] font-semibold text-amber-700 uppercase">3+ jeer maqan</div>
          <div className="text-xl font-bold text-amber-700 dark:text-amber-300 font-mono-numbers">
            {byStudent.filter((g) => countOf(g.items, 'Absent') >= 3).length}
          </div>
        </div>
      </div>

      {/* Results */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <CalendarRange className="w-4 h-4 text-[#005A51] dark:text-teal-300" />
          <span className="font-bold text-slate-800 dark:text-slate-100">
            {prettyDate(fromDate)} – {prettyDate(toDate)}
          </span>
        </div>

        {records.length === 0 ? (
          <p className="p-6 text-center text-slate-400">
            Muddadan wax {statuses.map((s) => STATUS_LABEL[s]).join(' / ')} ah lama diiwaangelin.
          </p>
        ) : view === 'student' ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {byStudent.map((g) => {
              const s = studentMap.get(g.studentId);
              const open = expanded === g.studentId;
              const absent = countOf(g.items, 'Absent');
              return (
                <div key={g.studentId}>
                  <button
                    type="button"
                    onClick={() => setExpanded(open ? null : g.studentId)}
                    className="w-full flex flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <div className="flex-1 min-w-[180px]">
                      <div className="font-bold text-slate-900 dark:text-slate-100">{s?.fullName || g.studentId}</div>
                      <div className="text-[11px] text-slate-500 font-mono-numbers">
                        {g.studentId} · {className(g.classId)}
                      </div>
                    </div>
                    {s?.guardianPhone && (
                      <span className="text-[11px] text-slate-500 font-mono-numbers">📞 {s.guardianPhone}</span>
                    )}
                    <span className={`px-2 py-0.5 rounded-md border font-bold ${STATUS_STYLE.Absent}`}>{absent} maqan</span>
                    {countOf(g.items, 'Late') > 0 && (
                      <span className={`px-2 py-0.5 rounded-md border font-bold ${STATUS_STYLE.Late}`}>
                        {countOf(g.items, 'Late')} daahay
                      </span>
                    )}
                    {countOf(g.items, 'Excused') > 0 && (
                      <span className={`px-2 py-0.5 rounded-md border font-bold ${STATUS_STYLE.Excused}`}>
                        {countOf(g.items, 'Excused')} fasax
                      </span>
                    )}
                    <span className="text-[11px] text-slate-400">Ugu dambeysay: {prettyDate(g.items[0].date)}</span>
                    {open ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                  </button>
                  {open && (
                    <div className="px-4 pb-3 flex flex-wrap gap-1.5">
                      {g.items.map((r) => (
                        <span key={r.id} className={`px-2 py-1 rounded-md border ${STATUS_STYLE[r.status]}`}>
                          {prettyDate(r.date)} · {STATUS_LABEL[r.status]}{subLabel(r)}
                          {r.remarks ? ` · ${r.remarks}` : ''}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {byDay.map(([date, list]) => (
              <div key={date} className="px-4 py-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-slate-900 dark:text-slate-100">{prettyDate(date)}</span>
                  <span className={`px-2 py-0.5 rounded-md border font-bold ${STATUS_STYLE.Absent}`}>
                    {list.filter((r) => r.status === 'Absent').length} maqan
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((r) => (
                    <span key={r.id} className={`px-2 py-1 rounded-md border ${STATUS_STYLE[r.status]}`}>
                      {studentMap.get(r.studentId)?.fullName || r.studentId}
                      <span className="opacity-70"> · {className(r.classId)} · {STATUS_LABEL[r.status]}{subLabel(r)}</span>
                      {r.remarks ? ` · ${r.remarks}` : ''}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
