import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { ExamMark, Examination, SchoolClass, Subject } from '../../types';
import { levelOf, isBoys } from './AutoPromotion';
import { RestoreResultsBanner } from './ResultHistory';
import { studentsForResults, makeSittingClass } from '../../utils/resultClass';
import { getSubjectsForClass } from '../../utils/classSubjects';
import { classResult } from '../../utils/classAverage';
import { downloadCSV } from '../../utils/exportCsv';
import {
  Trash2,
  Eye,
  ClipboardList,
  CalendarRange,
  CheckCircle2,
  XCircle,
  MinusCircle,
  Archive,
  ChevronDown,
  ChevronRight,
  Download,
  RotateCcw,
  Search,
  GraduationCap,
  AlertTriangle,
} from 'lucide-react';

/**
 * Sanad Dugsiyeed: sanadku wuxuu leeyahay laba semestar (bilaha 1–6 iyo 8–12).
 * Marka imtixaanka semestarka labaad la dhammeeyo, sanadka waa la xiraa:
 *  - natiijooyinka, imtixaannada iyo xaadirinta waxaa lagu kaydiyaa "Kaydka Sanadaha"
 *  - ardayda gudubtay fasalka xiga ayay u dalacayaan, kuwa dhacay fasalkooda ayay ku celinayaan
 *  - sanadka cusub buundooyinku eber ayay ka bilaabanayaan
 */

interface IndexEntry {
  year: string;
  newYear: string;
  closedAt: string;
  closedBy: string;
  students: number;
  promoted: number;
  marks: number;
  exams: number;
  examIds?: string[];
  /** Inta buundo ee sanadkan ka mid ah oo nidaamka hadda ku jirta */
  liveMarks?: number;
}
interface ArchiveStudent {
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
interface YearArchive extends Omit<IndexEntry, 'marks' | 'exams'> {
  studentList: ArchiveStudent[];
  classes: SchoolClass[];
  subjects: Subject[];
  exams: Examination[];
  marks: ExamMark[];
  attendanceSummary: Record<string, { present: number; absent: number; late: number; excused: number }>;
  attendanceReset: boolean;
  moves: { studentId: string; fromClassId: string; toClassId: string }[];
}

const card = 'bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-xs';
const input = 'px-2 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg';
const classLabel = (c?: SchoolClass) => (c ? `${c.name} (${c.section}) · ${c.shift || 'Subax'}` : '—');
/** "2026–2027" → "2026"; "2026" → "2026" */
const closingYearOf = (y: string) => String(y || '').match(/\d{4}/)?.[0] || String(new Date().getFullYear());
const nextYearOf = (y: string) => String(Number(closingYearOf(y)) + 1);
const pct1 = (n: number) => `${Math.round(n * 10) / 10}%`;

/* ───────────────────────────── 1. Xiridda sanadka ───────────────────────────── */

const RolloverWizard: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { allClasses, students, exams, examYears, marks: allMarks, subjects, settings, apiFetch, showToast } = useApp();
  // Sanadka hadda oo keliya: imtixaannada sanad hore la xiray laguma daro
  const openExams = exams.filter((e) => e.status !== 'Archived' && !examYears[e.id]);
  const marks = useMemo(() => allMarks.filter((m) => !examYears[m.examId]), [allMarks, examYears]);

  const [closingYear, setClosingYear] = useState(closingYearOf(settings.academicYear || ''));
  const [newYear, setNewYear] = useState(nextYearOf(settings.academicYear || ''));
  const [examIds, setExamIds] = useState<string[]>(openExams.map((e) => e.id));
  const [passPct, setPassPct] = useState(50);
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [overrides, setOverrides] = useState<Record<string, boolean>>({}); // studentId -> dalacsii?
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [resetAttendance, setResetAttendance] = useState(true);
  const [keepResults, setKeepResults] = useState(true);
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);

  const defaultTarget = (c: SchoolClass) => {
    const lv = levelOf(c);
    if (lv < 0) return '';
    const cands = allClasses
      .filter((x) => x.id !== c.id && (x.shift || 'Subax') === (c.shift || 'Subax') && levelOf(x) > lv && isBoys(x) === isBoys(c))
      .sort((a, b) => levelOf(a) - levelOf(b));
    return cands[0]?.id || '';
  };

  const rows = useMemo(() => {
    const ids = new Set(examIds);
    const marksBy = new Map<string, ExamMark[]>();
    marks.forEach((m) => {
      if (!ids.has(m.examId)) return;
      marksBy.set(m.studentId, [...(marksBy.get(m.studentId) || []), m]);
    });
    return allClasses
      .map((c) => {
        const subjIds = getSubjectsForClass(subjects, allClasses, c.id).map((s) => s.id);
        const res = students
          .filter((s) => s.classId === c.id && s.status === 'Active')
          .map((s) => {
            const ms = marksBy.get(s.id) || [];
            if (ms.length === 0) return { s, pct: null as number | null, pass: false };
            // imtixaan kasta: wadarta / dhammaan maadooyinka fasalka; kadibna celceliska imtixaannada
            const perExam = [...new Set(ms.map((m) => m.examId))].map((eid) => classResult(ms.filter((m) => m.examId === eid), subjIds));
            const got = perExam.reduce((a, r) => a + r.got, 0);
            const max = perExam.reduce((a, r) => a + r.max, 0);
            const pct = max > 0 ? (got / max) * 100 : 0;
            return { s, pct, pass: pct >= passPct };
          })
          .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
        return { c, res, target: targets[c.id] ?? defaultTarget(c) };
      })
      .filter((r) => r.res.length > 0)
      .sort((a, b) => levelOf(a.c) - levelOf(b.c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allClasses, students, marks, subjects, examIds, passPct, targets]);

  const willPromote = (r: (typeof rows)[number], x: (typeof rows)[number]['res'][number]) =>
    !!r.target && (overrides[x.s.id] ?? x.pass);

  const moves = rows.flatMap((r) => r.res.filter((x) => willPromote(r, x)).map((x) => ({ studentId: x.s.id, toClassId: r.target })));
  const totals = rows.reduce(
    (a, r) => {
      r.res.forEach((x) => {
        if (willPromote(r, x)) a.up++;
        else a.stay++;
        if (x.pct === null) a.none++;
        else if (!x.pass) a.fail++;
      });
      return a;
    },
    { up: 0, stay: 0, fail: 0, none: 0 }
  );
  const missingTarget = rows.filter((r) => !r.target && r.res.some((x) => x.pass));

  const run = async () => {
    setBusy(true);
    try {
      const res = await apiFetch('/api/academic-year/rollover', {
        method: 'POST',
        body: JSON.stringify({ closingYear: closingYear.trim(), newYear: newYear.trim(), moves, resetAttendance, keepResults }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Sanadka lama xiri karin.');
        return;
      }
      showToast(`Sanadka ${closingYear} waa la kaydiyay. ${moves.length} arday ayaa la dalacsiiyay. Ku soo dhawoow ${newYear}!`);
      onDone();
      setTimeout(() => window.location.reload(), 1200);
    } finally {
      setBusy(false);
    }
  };

  const canRun = !busy && closingYear.trim() && newYear.trim() && closingYear.trim() !== newYear.trim() && confirmText.trim() === newYear.trim();

  return (
    <div className="space-y-4">
      {/* Tallaabada 1 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <label>
          <div className="font-semibold text-slate-600 dark:text-slate-300 mb-1">1. Sanadka la xirayo (kaydka)</div>
          <input value={closingYear} onChange={(e) => setClosingYear(e.target.value)} className={`${input} w-full`} placeholder="2026" />
        </label>
        <label>
          <div className="font-semibold text-slate-600 dark:text-slate-300 mb-1">Sanadka cusub</div>
          <input value={newYear} onChange={(e) => setNewYear(e.target.value)} className={`${input} w-full`} placeholder="2027" />
        </label>
        <label>
          <div className="font-semibold text-slate-600 dark:text-slate-300 mb-1">Heerka gudbitaanka (%)</div>
          <input
            type="number"
            min={1}
            max={100}
            value={passPct}
            onChange={(e) => setPassPct(Math.max(1, Math.min(100, Number(e.target.value) || 50)))}
            className={`${input} w-24`}
          />
        </label>
      </div>

      {/* Tallaabada 2 */}
      <div>
        <div className="font-semibold text-slate-600 dark:text-slate-300 mb-1">
          2. Imtixaannada go'aaminaya gudbitaanka (semestarka 1 iyo 2):
        </div>
        {openExams.length === 0 ? (
          <div className="text-slate-500">Imtixaan furan ma jiro.</div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {openExams.map((e) => (
              <button
                key={e.id}
                onClick={() => setExamIds((p) => (p.includes(e.id) ? p.filter((x) => x !== e.id) : [...p, e.id]))}
                className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold ${
                  examIds.includes(e.id) ? 'bg-[#005A51] text-white border-[#005A51]' : 'border-slate-300 text-slate-600 dark:text-slate-300'
                }`}
              >
                {e.title}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-3 mt-2 text-[11px] font-semibold">
          <span className="text-emerald-700">Dalacaya: {totals.up}</span>
          <span className="text-slate-600 dark:text-slate-300">Fasalka ku celinaya: {totals.stay}</span>
          <span className="text-rose-600">Dhacay: {totals.fail}</span>
          <span className="text-slate-500">Natiijo ma leh: {totals.none}</span>
        </div>
      </div>

      {/* Tallaabada 3: fasallada */}
      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
        <table className="w-full text-left">
          <thead className="text-[10px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/60">
            <tr>
              <th className="py-2 px-3">3. Fasalka hadda</th>
              <th className="py-2 px-3">Gudbay / Dhacay / Ma leh</th>
              <th className="py-2 px-3">Sanadka cusub wuxuu u gudbayaa</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const p = r.res.filter((x) => x.pass).length;
              const f = r.res.filter((x) => x.pct !== null && !x.pass).length;
              const n = r.res.filter((x) => x.pct === null).length;
              const isOpen = !!open[r.c.id];
              const tgt = allClasses.find((x) => x.id === r.target);
              return (
                <React.Fragment key={r.c.id}>
                  <tr className="border-t border-slate-100 dark:border-slate-800 align-top">
                    <td className="py-2 px-3">
                      <button
                        onClick={() => setOpen((o) => ({ ...o, [r.c.id]: !isOpen }))}
                        className="flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-100 text-left"
                      >
                        {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                        {classLabel(r.c)}
                        <span className="text-slate-400 font-normal ml-1">· {r.res.length}</span>
                      </button>
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="w-3 h-3" />
                        {p}
                      </span>
                      <span className="inline-flex items-center gap-1 text-rose-600 ml-2">
                        <XCircle className="w-3 h-3" />
                        {f}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-400 ml-2">
                        <MinusCircle className="w-3 h-3" />
                        {n}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <select
                        value={r.target}
                        onChange={(e) => setTargets((t) => ({ ...t, [r.c.id]: e.target.value }))}
                        className={`${input} max-w-[260px]`}
                      >
                        <option value="">— Ha dalacsiin (fasalkooda ku sii jira) —</option>
                        {allClasses
                          .filter((x) => x.id !== r.c.id)
                          .sort((a, b) => levelOf(a) - levelOf(b))
                          .map((x) => (
                            <option key={x.id} value={x.id}>
                              {classLabel(x)}
                              {x.isActive === false ? ' (la furayaa)' : ''}
                            </option>
                          ))}
                      </select>
                      {!r.target && p > 0 && (
                        <div className="text-[10px] text-amber-600 mt-1 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> Fasalka xiga lama helin — samee ama dooro.
                        </div>
                      )}
                      {tgt?.isActive === false && <div className="text-[10px] text-sky-600 mt-1">Fasalkan waa la furayaa.</div>}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={3} className="px-3 pb-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                          {r.res.map((x) => {
                            const up = willPromote(r, x);
                            return (
                              <label
                                key={x.s.id}
                                className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border cursor-pointer ${
                                  up ? 'border-emerald-200 bg-emerald-50/60 dark:bg-emerald-900/20' : 'border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  disabled={!r.target}
                                  checked={up}
                                  onChange={(e) => setOverrides((o) => ({ ...o, [x.s.id]: e.target.checked }))}
                                />
                                <span className="flex-1 truncate text-slate-700 dark:text-slate-200">{x.s.fullName}</span>
                                <span
                                  className={`font-bold ${x.pct === null ? 'text-slate-400' : x.pass ? 'text-emerald-700' : 'text-rose-600'}`}
                                >
                                  {x.pct === null ? '—' : pct1(x.pct)}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1">
                          Calaamadda ✓ = wuu dalacayaa. Waad beddeli kartaa arday kasta (tusaale imtixaan dib loo celiyay).
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {missingTarget.length > 0 && (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
          {missingTarget.length} fasal oo leh arday gudbay ayaan lahayn fasal xiga ({missingTarget.map((r) => r.c.name).join(', ')}). Ardaydaas
          fasalkooda ayay ku sii jiri doonaan ilaa aad fasal u doorato.
        </div>
      )}

      {/* Tallaabada 4 */}
      <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/60 dark:bg-rose-900/10 space-y-3">
        <div className="font-bold text-rose-800 dark:text-rose-300 text-sm">4. Xaqiiji xiridda sanadka</div>
        <ul className="list-disc ml-5 text-slate-700 dark:text-slate-300 space-y-0.5">
          <li>
            Natiijooyinka ({marks.length} buundo), imtixaannada ({openExams.length}) iyo xogta ardayda waxaa lagu kaydinayaa{' '}
            <b>Kaydka Sanadka {closingYear || '…'}</b>.
          </li>
          <li>
            <b>{totals.up}</b> arday ayaa u dalacaya fasalka xiga; <b>{totals.stay}</b> fasalkooda ayay ku celinayaan.
          </li>
          <li>
            {keepResults ? (
              <>
                Natiijooyinka imtixaannada hadda <b>nidaamka way ku sii jirayaan</b> ilaa aad adigu ka saarto (Maamulka Natiijooyinka).
              </>
            ) : (
              <>
                Sanadka <b>{newYear || '…'}</b> buundooyinku eber ayay ka bilaabanayaan.
              </>
            )}
          </li>
        </ul>
        <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
          <input type="checkbox" checked={keepResults} onChange={(e) => setKeepResults(e.target.checked)} />
          Natiijooyinka imtixaannada nidaamka ha ku sii jiraan ilaa aan anigu ka saaro (lagu taliyay)
        </label>
        <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
          <input type="checkbox" checked={resetAttendance} onChange={(e) => setResetAttendance(e.target.checked)} />
          Xaadirinta sidoo kale eber ka bilow (tii hore waa la kaydinayaa)
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label>
            <div className="text-slate-600 dark:text-slate-300 mb-1">
              Si aad u xaqiijiso, qor sanadka cusub: <b>{newYear}</b>
            </div>
            <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} className={`${input} w-32`} />
          </label>
          <button
            disabled={!canRun}
            onClick={run}
            className="px-4 py-2 font-bold text-white bg-[#005A51] hover:bg-[#00473f] rounded-lg disabled:opacity-40 flex items-center gap-2"
          >
            <GraduationCap className="w-4 h-4" />
            {busy ? 'Waa la xirayaa…' : `Xir ${closingYear || 'sanadka'} · Bilow ${newYear || 'sanad cusub'}`}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ───────────────────────────── 2. Kaydka sanadaha ───────────────────────────── */

const ArchiveViewer: React.FC<{
  index: IndexEntry[];
  year: string;
  setYear?: (y: string) => void;
  reload: () => void;
  hideChips?: boolean;
  liveData?: YearArchive;
  focusExamId?: string;
}> = ({ index, year, setYear, reload, hideChips, liveData, focusExamId }) => {
  const { apiFetch, showToast, currentUser, allClasses, examYears } = useApp();
  const [data, setData] = useState<YearArchive | null>(null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'class' | 'student'>('class');
  const [classId, setClassId] = useState('');
  const [examIds, setExamIds] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [studentId, setStudentId] = useState('');

  const applyData = (a: YearArchive, examFocus?: string) => {
    setData(a);
    const used = new Set(a.marks.map((m) => m.examId));
    const usedList = a.exams.filter((e) => used.has(e.id)).map((e) => e.id);
    const ids = examFocus && used.has(examFocus) ? [examFocus] : usedList;
    setExamIds(ids);
    const idSet = new Set(ids);
    const subjClass = new Map(a.subjects.map((x) => [x.id, x.classId]));
    const withMarks = a.classes.filter((c) => a.marks.some((m) => idSet.has(m.examId) && subjClass.get(m.subjectId) === c.id));
    const withStudents = a.classes.filter((c) => a.studentList.some((s) => s.classId === c.id && s.status === 'Active'));
    setClassId((cur) => (cur && a.classes.some((c) => c.id === cur) ? cur : withMarks[0]?.id || withStudents[0]?.id || ''));
  };

  useEffect(() => {
    if (liveData) applyData(liveData, focusExamId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveData, focusExamId]);

  useEffect(() => {
    if (!year || liveData) return;
    let cancelled = false;
    setLoading(true);
    setData(null);
    apiFetch(`/api/year-archives/${encodeURIComponent(year)}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled || !d.archive) return;
        applyData(d.archive as YearArchive);
      })
      .catch(() => showToast('Kaydka lama soo dejin karin.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year]);

  const usedExams = useMemo(() => {
    if (!data) return [];
    const used = new Set(data.marks.map((m) => m.examId));
    return data.exams.filter((e) => used.has(e.id));
  }, [data]);

  const classesWithMarks = useMemo(() => {
    const subjClass = new Map((data?.subjects || []).map((s) => [s.id, s.classId] as const));
    return new Set((data?.marks || []).map((m) => subjClass.get(m.subjectId) || ''));
  }, [data]);

  const classTable = useMemo(() => {
    if (!data || !classId) return null;
    const subs = getSubjectsForClass(data.subjects, data.classes, classId);
    const subjIds = subs.map((s) => s.id);
    const ids = new Set(examIds);
    const studs = studentsForResults({
      students: data.studentList.filter((s) => s.status === 'Active' || data.marks.some((m) => m.studentId === s.id && ids.has(m.examId))),
      marks: data.marks,
      subjects: data.subjects,
      classes: data.classes,
      classId,
      examIds,
      onlyWithMarks: !!liveData && examIds.length > 0 && examIds.every((id) => !!examYears[id]),
    });
    const rows = studs
      .map((s) => {
        const ms = data.marks.filter((m) => m.studentId === s.id && ids.has(m.examId));
        const perSubject = subs.map((sub) => {
          const xs = ms.filter((m) => m.subjectId === sub.id);
          return xs.length ? xs.reduce((a, m) => a + (Number(m.marksObtained) || 0), 0) : null;
        });
        const perExam = [...new Set(ms.map((m) => m.examId))].map((eid) => classResult(ms.filter((m) => m.examId === eid), subjIds));
        const got = perExam.reduce((a, r) => a + r.got, 0);
        const max = perExam.reduce((a, r) => a + r.max, 0);
        return { s, perSubject, got: Math.round(got * 10) / 10, max, pct: max > 0 ? (got / max) * 100 : null };
      })
      .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
    return { subs, rows };
  }, [data, classId, examIds, examYears, liveData]);

  const className = (id: string, list: SchoolClass[]) => classLabel(list.find((c) => c.id === id));

  const exportClass = () => {
    if (!data || !classTable) return;
    const headers = ['#', 'Aqoonsi', 'Magaca', ...classTable.subs.map((s) => s.nameArabic || s.nameSomali), 'Wadarta', 'Boqolley'];
    const rows = classTable.rows.map((r, i) => [
      i + 1,
      r.s.id,
      r.s.fullName,
      ...r.perSubject.map((v) => (v === null ? '' : v)),
      r.got,
      r.pct === null ? '' : Math.round(r.pct * 10) / 10,
    ]);
    const cls = data.classes.find((c) => c.id === classId);
    downloadCSV(`Natiijada_${data.year}_${(cls?.name || classId).replace(/\s+/g, '_')}.csv`, headers, rows);
  };

  const matches = useMemo(() => {
    if (!data || q.trim().length < 2) return [];
    const t = q.trim().toLowerCase();
    return data.studentList
      .filter((s) => s.fullName.toLowerCase().includes(t) || s.id.toLowerCase().includes(t) || (s.arabicName || '').includes(q.trim()))
      .slice(0, 12);
  }, [data, q]);

  const student = data?.studentList.find((s) => s.id === studentId);
  const studentCard = useMemo(() => {
    if (!data || !student) return null;
    const ms = data.marks.filter((m) => m.studentId === student.id);
    // maadooyinka fasalkii imtixaanka la galay (ardaygu hadda fasal kale ayuu joogi karaa)
    const markClass = makeSittingClass(data.subjects, data.classes)(ms, student.classId);
    const subs = getSubjectsForClass(data.subjects, data.classes, markClass);
    const subjIds = subs.map((s) => s.id);
    const examsHere = data.exams.filter((e) => ms.some((m) => m.examId === e.id));
    const byExam = examsHere.map((e) => ({ e, r: classResult(ms.filter((m) => m.examId === e.id), subjIds) }));
    const got = byExam.reduce((a, x) => a + x.r.got, 0);
    const max = byExam.reduce((a, x) => a + x.r.max, 0);
    const move = data.moves.find((m) => m.studentId === student.id);
    return { markClass, subs, ms, examsHere, byExam, pct: max > 0 ? (got / max) * 100 : null, move, att: data.attendanceSummary[student.id] };
  }, [data, student]);

  const undo = async () => {
    if (!data) return;
    if (!window.confirm(`Dib u celi xiridda sanadka ${data.year}? Ardayda la dalacsiiyay fasalladoodii hore ayay ku noqonayaan, natiijooyinkii hore-na waa la soo celinayaa.`))
      return;
    const res = await apiFetch(`/api/year-archives/${encodeURIComponent(data.year)}/undo`, { method: 'POST' });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(d.error || 'Dib-u-celintu way fashilantay.');
      return;
    }
    showToast(`Sanadka ${data.year} dib ayaa loo furay.`);
    reload();
    setTimeout(() => window.location.reload(), 1200);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {!hideChips && index.map((a) => (
          <button
            key={a.year}
            onClick={() => setYear?.(a.year)}
            className={`px-3 py-1.5 rounded-lg border font-bold ${
              year === a.year ? 'bg-[#005A51] text-white border-[#005A51]' : 'border-slate-300 text-slate-700 dark:text-slate-200'
            }`}
          >
            {a.year}
          </button>
        ))}
        {data && !liveData && (
          <span className="text-slate-500 ml-1">
            La xiray {data.closedAt.slice(0, 10)} · {data.closedBy} · {data.students} arday · {data.promoted} la dalacsiiyay · {data.marks.length} buundo
          </span>
        )}
        {data && !liveData && currentUser?.role === 'Super Admin' && index[0]?.year === data.year && (
          <button onClick={undo} className="ml-auto flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-300 text-rose-700 font-semibold">
            <RotateCcw className="w-3.5 h-3.5" /> Dib u celi xiriddan
          </button>
        )}
      </div>

      {loading && <div className="text-slate-500">Waa la soo dejinayaa…</div>}

      {data && (
        <>
          <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg w-fit">
            {(['class', 'student'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 rounded-md font-semibold ${mode === m ? 'bg-white dark:bg-slate-900 shadow-2xs' : 'text-slate-600 dark:text-slate-300'}`}
              >
                {m === 'class' ? 'Natiijada fasalka' : 'Natiijada ardayga'}
              </button>
            ))}
          </div>

          {mode === 'class' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-end gap-3">
                <label>
                  <div className="font-semibold text-slate-600 dark:text-slate-300 mb-1">Fasalka (sanadkaas)</div>
                  <select value={classId} onChange={(e) => setClassId(e.target.value)} className={`${input} max-w-[280px]`}>
                    {data.classes
                      .filter(
                        (c) =>
                          data.studentList.some((s) => s.classId === c.id && s.status === 'Active') || classesWithMarks.has(c.id)
                      )
                      .sort((a, b) => levelOf(a) - levelOf(b))
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {classLabel(c)}
                        </option>
                      ))}
                  </select>
                </label>
                <div>
                  <div className="font-semibold text-slate-600 dark:text-slate-300 mb-1">Imtixaannada</div>
                  <div className="flex flex-wrap gap-1.5">
                    {usedExams.map((e) => (
                      <button
                        key={e.id}
                        onClick={() => setExamIds((p) => (p.includes(e.id) ? p.filter((x) => x !== e.id) : [...p, e.id]))}
                        className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold ${
                          examIds.includes(e.id) ? 'bg-[#005A51] text-white border-[#005A51]' : 'border-slate-300 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {e.title}
                      </button>
                    ))}
                  </div>
                </div>
                <button onClick={exportClass} className="ml-auto flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 font-semibold">
                  <Download className="w-3.5 h-3.5" /> Excel (CSV)
                </button>
              </div>
              {classTable && (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-left whitespace-nowrap">
                    <thead className="text-[10px] text-slate-500 bg-slate-50 dark:bg-slate-800/60">
                      <tr>
                        <th className="py-2 px-2">#</th>
                        <th className="py-2 px-2">Ardayga</th>
                        {classTable.subs.map((s) => (
                          <th key={s.id} className="py-2 px-2 text-center" dir="rtl">
                            {s.nameArabic || s.nameSomali}
                          </th>
                        ))}
                        <th className="py-2 px-2 text-center">Wadarta</th>
                        <th className="py-2 px-2 text-center">%</th>
                        {!liveData && <th className="py-2 px-2">Sanadka xiga</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {classTable.rows.map((r, i) => {
                        const mv = data.moves.find((m) => m.studentId === r.s.id);
                        return (
                          <tr key={r.s.id} className="border-t border-slate-100 dark:border-slate-800">
                            <td className="py-1.5 px-2 text-slate-400">{i + 1}</td>
                            <td className="py-1.5 px-2 font-semibold text-slate-800 dark:text-slate-100">
                              <button onClick={() => { setStudentId(r.s.id); setMode('student'); }} className="hover:underline text-left">
                                {r.s.fullName}
                              </button>
                            </td>
                            {r.perSubject.map((v, j) => (
                              <td key={j} className="py-1.5 px-2 text-center">
                                {v === null ? <span className="text-slate-300">—</span> : v}
                              </td>
                            ))}
                            <td className="py-1.5 px-2 text-center font-bold">{r.got}</td>
                            <td className={`py-1.5 px-2 text-center font-bold ${r.pct === null ? 'text-slate-400' : r.pct >= 50 ? 'text-emerald-700' : 'text-rose-600'}`}>
                              {r.pct === null ? '—' : pct1(r.pct)}
                            </td>
                            {!liveData && (
                            <td className="py-1.5 px-2 text-[11px]">
                              {mv ? (
                                <span className="text-emerald-700">↑ {className(mv.toClassId, data.classes)}</span>
                              ) : (
                                <span className="text-slate-500">Fasalka ku celiyay</span>
                              )}
                            </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {mode === 'student' && (
            <div className="space-y-3">
              <div className="relative max-w-sm">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Magaca ama aqoonsiga ardayga…" className={`${input} w-full pl-8`} />
                {matches.length > 0 && (
                  <div className="absolute z-10 mt-1 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg">
                    {matches.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => { setStudentId(s.id); setQ(''); }}
                        className="block w-full text-left px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {s.fullName} <span className="text-slate-400">· {s.id} · {className(s.classId, data.classes)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {!student && <div className="text-slate-500">Raadi arday si aad u aragto natiijadiisii sanadka {data.year}.</div>}
              {student && studentCard && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{student.fullName}</div>
                      <div className="text-slate-500" dir="rtl">{student.arabicName}</div>
                      <div className="text-slate-500 mt-0.5">
                        {student.id} · Sanadka {data.year}: {className(studentCard.markClass, data.classes)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className={`text-2xl font-extrabold ${studentCard.pct === null ? 'text-slate-400' : studentCard.pct >= 50 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {studentCard.pct === null ? '—' : pct1(studentCard.pct)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {liveData ? '' : studentCard.move ? `↑ U gudbay: ${className(studentCard.move.toClassId, data.classes.length ? data.classes : allClasses)}` : 'Fasalka ku celiyay'}
                      </div>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left whitespace-nowrap">
                      <thead className="text-[10px] text-slate-500 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-1.5 pr-3">Maadada</th>
                          {studentCard.examsHere.map((e) => (
                            <th key={e.id} className="py-1.5 px-2 text-center">{e.title}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {studentCard.subs.map((s) => (
                          <tr key={s.id} className="border-b border-slate-100 dark:border-slate-800">
                            <td className="py-1.5 pr-3" dir="rtl">{s.nameArabic || s.nameSomali}</td>
                            {studentCard.examsHere.map((e) => {
                              const m = studentCard.ms.find((x) => x.examId === e.id && x.subjectId === s.id);
                              return (
                                <td key={e.id} className="py-1.5 px-2 text-center">
                                  {m ? `${m.marksObtained}/${m.maxMarks}` : <span className="text-slate-300">—</span>}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                        <tr className="font-bold">
                          <td className="py-1.5 pr-3">Boqolley</td>
                          {studentCard.byExam.map((x) => (
                            <td key={x.e.id} className="py-1.5 px-2 text-center">{pct1(x.r.pct)}</td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  {studentCard.att && (
                    <div className="flex flex-wrap gap-3 text-[11px]">
                      <span className="text-emerald-700">Joogay: {studentCard.att.present}</span>
                      <span className="text-rose-600">Maqnaa: {studentCard.att.absent}</span>
                      <span className="text-amber-600">Daahay: {studentCard.att.late}</span>
                      <span className="text-slate-500">Fasax: {studentCard.att.excused}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

/* ───────────────────────────── 3. Maamulka natiijooyinka (sanadka hadda) ───────────────────────────── */

interface RemovedEntry {
  examId: string;
  examTitle: string;
  academicYear: string;
  prevStatus: string;
  marks: number;
  removedAt: string;
  removedBy: string;
}

const ResultsManager: React.FC<{ index: IndexEntry[] }> = ({ index }) => {
  const { students, allClasses, subjects, exams, examYears, marks, settings, apiFetch, showToast, currentUser } = useApp();
  const isSuper = currentUser?.role === 'Super Admin';
  const [removed, setRemoved] = useState<RemovedEntry[]>([]);
  const [focus, setFocus] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState('');

  const loadRemoved = () =>
    apiFetch('/api/exam-results/removed')
      .then((r) => (r.ok ? r.json() : { removed: [] }))
      .then((d) => setRemoved(Array.isArray(d.removed) ? d.removed : []))
      .catch(() => setRemoved([]));
  useEffect(() => {
    loadRemoved();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stats = useMemo(() => {
    const m = new Map<string, { n: number; studs: Set<string> }>();
    marks.forEach((x) => {
      const cur = m.get(x.examId) || { n: 0, studs: new Set<string>() };
      cur.n++;
      cur.studs.add(x.studentId);
      m.set(x.examId, cur);
    });
    return m;
  }, [marks]);
  const inSystem = exams.filter((e) => stats.has(e.id));

  const live = useMemo<YearArchive>(
    () => ({
      year: settings.academicYear || '',
      newYear: '',
      closedAt: '',
      closedBy: '',
      students: 0,
      promoted: 0,
      studentList: students
        .filter((s) => !s.isDeleted)
        .map((s) => ({
          id: s.id,
          rollNumber: s.rollNumber,
          fullName: s.fullName,
          arabicName: s.arabicName,
          gender: s.gender,
          classId: s.classId,
          section: s.section,
          shift: s.shift || 'Subax',
          status: s.status,
        })),
      classes: allClasses,
      subjects,
      exams,
      marks,
      attendanceSummary: {},
      attendanceReset: false,
      moves: [],
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [students, allClasses, subjects, exams, marks, settings.academicYear]
  );

  const remove = async (examId: string, title: string, n: number) => {
    if (!window.confirm(`Natiijada "${title}" (${n} buundo) nidaamka ka saar?\n\nArdayda iyo macallimiinta kama muuqan doonto. Waa la kaydinayaa, dib ayaadna u soo celin kartaa.`))
      return;
    setBusy(examId);
    try {
      const res = await apiFetch(`/api/exam-results/${encodeURIComponent(examId)}/remove`, { method: 'POST' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(d.error || 'Lama saari karin.');
      showToast(`"${title}" nidaamka waa laga saaray (${d.removed} buundo waa kaydsan yihiin).`);
      setTimeout(() => window.location.reload(), 900);
    } finally {
      setBusy('');
    }
  };
  const restore = async (examId: string, title: string) => {
    setBusy(examId);
    try {
      const res = await apiFetch(`/api/exam-results/${encodeURIComponent(examId)}/restore`, { method: 'POST' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(d.error || 'Lama soo celin karin.');
      showToast(`"${title}" dib ayaa loo soo celiyay (${d.restored} buundo).`);
      setTimeout(() => window.location.reload(), 900);
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-4">
      <RestoreResultsBanner archives={index.map((a) => ({ year: a.year, marks: a.marks, liveMarks: a.liveMarks ?? 0 }))} />
      <div className={card}>
        <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2 mb-1">
          <ClipboardList className="w-4 h-4 text-[#005A51]" /> Maamulka Natiijooyinka
        </h4>
        <p className="text-slate-500 mb-3">
          Natiijada imtixaan kasta nidaamka way ku jirtaa (ardayda, macallimiinta iyo warbixinnada) ilaa aad adigu ka saarto. Wax la saaro waa la
          kaydiyaa, waana dib loo soo celin karaa.
        </p>
        {inSystem.length === 0 ? (
          <div className="text-slate-500">Imtixaan buundo leh hadda nidaamka kuma jiro.</div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left whitespace-nowrap">
              <thead className="text-[10px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/60">
                <tr>
                  <th className="py-2 px-3">Imtixaanka</th>
                  <th className="py-2 px-3">Sanadka</th>
                  <th className="py-2 px-3 text-center">Arday</th>
                  <th className="py-2 px-3 text-center">Buundo</th>
                  <th className="py-2 px-3">Kayd</th>
                  <th className="py-2 px-3 text-right">Ficil</th>
                </tr>
              </thead>
              <tbody>
                {inSystem.map((e) => {
                  const st = stats.get(e.id)!;
                  const year = examYears[e.id] || settings.academicYear || '';
                  const archived = !!examYears[e.id];
                  return (
                    <tr key={e.id} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-100">{e.title}</td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{year || '—'}</td>
                      <td className="py-2 px-3 text-center">{st.studs.size}</td>
                      <td className="py-2 px-3 text-center">{st.n}</td>
                      <td className="py-2 px-3">
                        {archived ? <span className="text-emerald-700">✓ Sanadka waa kaydsan</span> : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-2 px-3 text-right space-x-1.5">
                        <button
                          onClick={() => setFocus(e.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <Eye className="w-3.5 h-3.5" /> Eeg natiijada
                        </button>
                        {isSuper && (
                          <button
                            disabled={busy === e.id}
                            onClick={() => remove(e.id, e.title, st.n)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-300 text-rose-700 font-semibold disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Ka saar
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {removed.length > 0 && (
          <div className="mt-4">
            <div className="font-semibold text-slate-600 dark:text-slate-300 mb-1.5">La saaray (kaydsan):</div>
            <div className="space-y-1.5">
              {removed.map((r) => (
                <div key={r.examId} className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">{r.examTitle}</span>
                  <span className="text-slate-500">
                    {r.academicYear} · {r.marks} buundo · {r.removedAt.slice(0, 10)} · {r.removedBy}
                  </span>
                  {isSuper && (
                    <button
                      disabled={busy === r.examId}
                      onClick={() => restore(r.examId, r.examTitle)}
                      className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 text-emerald-700 font-semibold disabled:opacity-40"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Soo celi
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className={card}>
        <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2 mb-3">
          <Search className="w-4 h-4 text-[#005A51]" /> Raadi natiijada imtixaanka hadda (fasal ama arday)
        </h4>
        {inSystem.length === 0 ? (
          <div className="text-slate-500">Natiijo la raadiyo ma jirto.</div>
        ) : (
          <ArchiveViewer index={[]} year={live.year} reload={() => undefined} hideChips liveData={live} focusExamId={focus} />
        )}
      </div>
    </div>
  );
};

/* ───────────────────────────── Guud ───────────────────────────── */

export const AcademicYearPanel: React.FC<{ standalone?: boolean }> = ({ standalone }) => {
  const { settings, apiFetch, currentUser, updateSettings, showToast, students, marks, exams } = useApp();
  const [index, setIndex] = useState<IndexEntry[]>([]);
  const [showWizard, setShowWizard] = useState(false);
  const [selected, setSelected] = useState<string>('__current');
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(settings.academicYear || '');
  const isSuper = currentUser?.role === 'Super Admin';
  const canClose = isSuper || currentUser?.role === 'Administrator';

  const load = () =>
    apiFetch('/api/year-archives')
      .then((r) => (r.ok ? r.json() : { archives: [] }))
      .then((d) => setIndex(Array.isArray(d.archives) ? d.archives : []))
      .catch(() => setIndex([]));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => setLabel(settings.academicYear || ''), [settings.academicYear]);

  const month = new Date().getMonth() + 1;
  const semester = month <= 6 ? 1 : month >= 8 ? 2 : null;
  const isCurrent = selected === '__current';

  const saveLabel = () => {
    const v = label.trim();
    if (!v) return;
    if (index.some((a) => a.year === v)) {
      showToast(`"${v}" waa sanad horay loo xiray. Dooro magac kale.`);
      return;
    }
    updateSettings({ academicYear: v });
    setEditing(false);
    showToast(`Sanad dugsiyeedka hadda waxaa loo beddelay ${v}.`);
  };

  const chip = (active: boolean) =>
    `px-3.5 py-2 rounded-xl border text-left transition-colors ${
      active ? 'bg-[#FCA700] border-[#FCA700] text-[#003F39]' : 'border-white/25 text-white hover:bg-white/10'
    }`;

  return (
    <div className="space-y-5">
      <div className="rounded-xl p-5 text-white bg-gradient-to-br from-[#005A51] to-[#003F39] relative overflow-hidden">
        <div className="absolute -right-10 -top-10 w-48 h-48 rounded-full bg-white/5" />
        <div className="relative space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-[#FCA700] font-bold flex items-center gap-1.5">
                <CalendarRange className="w-3.5 h-3.5" /> Sanad Dugsiyeedka
              </div>
              <div className="text-white/75 text-xs mt-1">
                Semestarka 1: bilaha 1–6 · Semestarka 2: bilaha 8–12
                {semester ? ` · Hadda: Semestarka ${semester}` : ' · Hadda: fasaxa (bisha 7)'}
              </div>
            </div>
            {canClose && isCurrent && (
              <button
                onClick={() => setShowWizard((v) => !v)}
                className="px-4 py-2.5 rounded-lg bg-[#FCA700] text-[#003F39] font-extrabold text-xs flex items-center gap-2"
              >
                <GraduationCap className="w-4 h-4" />
                {showWizard ? 'Xir daaqadda' : 'Xir sanadka & bilow sanad cusub'}
              </button>
            )}
          </div>

          {/* Beddelka sanadka */}
          <div>
            <div className="text-[11px] text-white/70 mb-1.5">Dooro sanadka aad eegayso:</div>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setSelected('__current')} className={chip(isCurrent)}>
                <div className="text-lg font-extrabold leading-none">{settings.academicYear || '—'}</div>
                <div className="text-[10px] font-semibold mt-1 opacity-80">Sanadka hadda · furan</div>
              </button>
              {index.map((a) => (
                <button key={a.year} onClick={() => { setSelected(a.year); setShowWizard(false); }} className={chip(selected === a.year)}>
                  <div className="text-lg font-extrabold leading-none">{a.year}</div>
                  <div className="text-[10px] font-semibold mt-1 opacity-80">Kayd · {a.students} arday</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {isCurrent && (
        <div className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-slate-500">Sanadka hadda socda</div>
              {editing ? (
                <div className="flex items-center gap-2 mt-1">
                  <input value={label} onChange={(e) => setLabel(e.target.value)} className={`${input} w-36 text-sm font-bold`} autoFocus />
                  <button onClick={saveLabel} className="px-3 py-1.5 rounded-lg bg-[#005A51] text-white font-bold">Kaydi</button>
                  <button onClick={() => { setEditing(false); setLabel(settings.academicYear || ''); }} className="px-3 py-1.5 rounded-lg border border-slate-300">
                    Ka noqo
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">{settings.academicYear || '—'}</span>
                  {isSuper && (
                    <button onClick={() => setEditing(true)} className="px-2 py-1 rounded-md border border-slate-300 text-slate-600 dark:text-slate-300 font-semibold">
                      Beddel magaca
                    </button>
                  )}
                </div>
              )}
              <div className="text-[11px] text-slate-500 mt-1">
                "Beddel magaca" wuxuu beddelaa magaca sanadka oo keliya. Si ardayda loo dalacsiiyo natiijadana loo kaydiyo, isticmaal "Xir sanadka".
              </div>
            </div>
            <div className="flex gap-4 text-center">
              <div>
                <div className="text-xl font-extrabold text-[#005A51]">{students.filter((s) => s.status === 'Active').length}</div>
                <div className="text-[10px] text-slate-500">Arday firfircoon</div>
              </div>
              <div>
                <div className="text-xl font-extrabold text-[#005A51]">{exams.filter((e) => e.status !== 'Archived').length}</div>
                <div className="text-[10px] text-slate-500">Imtixaan furan</div>
              </div>
              <div>
                <div className="text-xl font-extrabold text-[#005A51]">{marks.length}</div>
                <div className="text-[10px] text-slate-500">Buundo</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {isCurrent && showWizard && canClose && (
        <div className={card}>
          <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100 mb-1">Sanad cusub: dalacsiinta ardayda iyo kaydinta natiijooyinka</h4>
          <p className="text-slate-500 mb-4">
            Ardayga boqolleydiisu (imtixaannada la doortay, dhammaan maadooyinka fasalka) gaarto heerka gudbitaanka wuxuu u dalacayaa fasalka xiga ee
            isla xilliga; kuwa dhacay fasalkooda ayay ku celinayaan. Wax walba waa la kaydinayaa, waana dib loo celin karaa.
          </p>
          <RolloverWizard onDone={load} />
        </div>
      )}

      {isCurrent && <ResultsManager index={index} />}

      {!isCurrent && (
        <div className={card}>
          <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2 mb-3">
            <Archive className="w-4 h-4 text-[#005A51]" /> Sanadka {selected} (kayd)
          </h4>
          <ArchiveViewer index={index} year={selected} reload={() => { load(); setSelected('__current'); }} hideChips />
        </div>
      )}

      {isCurrent && index.length === 0 && !standalone && (
        <div className={`${card} text-slate-500`}>
          <Archive className="w-4 h-4 inline mr-1 text-[#005A51]" /> Weli sanad lama xirin. Marka aad sanadka xirto, halkan ayuu ka soo muuqanayaa si aad
          natiijooyinkiisa u eegto.
        </div>
      )}
    </div>
  );
};
