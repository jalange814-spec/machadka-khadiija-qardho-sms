import React, { useMemo, useState } from 'react';
import { autoRemark } from '../../utils/autoRemark';
import { useApp } from '../../context/AppContext';
import { ExamMark, Student, Subject } from '../../types';
import { getSubjectsForClass } from '../../utils/classSubjects';
import { X, Upload, CheckCircle2, AlertTriangle, Scissors } from 'lucide-react';

/**
 * Soo geli natiijo ka 100 ah (warqadda natiijada) oo u kala jabi laba imtixaan:
 * Bille (tusaale 20%) iyo Final (inta kale, 80%). Isugeynta labada = buundadii asalka ahayd.
 * Ardayda waxaa lagu aqoonsadaa magaca Carabiga ama Soomaaliga, ID ama lambarka.
 */

const AR_DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;
export const normName = (v: string | undefined) =>
  (v || '')
    .replace(AR_DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ﷲ/g, 'الله')
    .replace(/عبد\s+ال/g, 'عبدال')
    .replace(/c\//gi, 'cabdi')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tokens = (v: string) => normName(v).split(' ').filter(Boolean);

function matchStudent(name: string, pool: Student[]): Student | null {
  const n = normName(name);
  if (!n) return null;
  const exact = pool.filter((s) => s.id.toLowerCase() === n || s.rollNumber?.toLowerCase() === n || normName(s.arabicName) === n || normName(s.fullName) === n);
  if (exact.length === 1) return exact[0];
  const t = tokens(name);
  const scored = pool
    .map((s) => {
      const st = new Set([...tokens(s.arabicName), ...tokens(s.fullName)]);
      const hit = t.filter((x) => st.has(x)).length;
      return { s, hit, first: st.has(t[0]) };
    })
    .filter((x) => x.first && x.hit >= Math.min(t.length, 3))
    .sort((a, b) => b.hit - a.hit);
  if (scored.length === 1 || (scored.length > 1 && scored[0].hit > scored[1].hit)) return scored[0].s;
  return null;
}

function matchSubject(header: string, subs: Subject[]): string {
  const h = normName(header);
  if (!h) return '';
  const names = (s: Subject) => [normName(s.nameArabic), normName(s.nameSomali), normName(s.code)].filter(Boolean);
  const exact = subs.find((s) => names(s).includes(h));
  if (exact) return exact.id;
  const starts = subs.filter((s) => names(s).some((x) => x.startsWith(h) || h.startsWith(x)));
  if (starts.length > 0) return starts.sort((a, b) => a.nameArabic.length - b.nameArabic.length)[0].id;
  const inc = subs.filter((s) => names(s).some((x) => x.includes(h) || h.includes(x)));
  return inc.sort((a, b) => a.nameArabic.length - b.nameArabic.length)[0]?.id || '';
}

const splitLine = (line: string) =>
  (line.includes('\t') ? line.split('\t') : line.split(/[,;،]/)).map((c) => c.replace(/"/g, '').trim());

interface Props {
  defaultClassId: string;
  onClose: () => void;
}

export const SplitResultsImport: React.FC<Props> = ({ defaultClassId, onClose }) => {
  const { classes, subjects, students, exams, addExams, updateExam, saveMarksBatch, showToast } = useApp();

  const [classId, setClassId] = useState(defaultClassId);
  const [text, setText] = useState('');
  const [sourceMax, setSourceMax] = useState(100);
  const [billePct, setBillePct] = useState(20);
  const [billeExamId, setBilleExamId] = useState<string>('__new');
  const [finalExamId, setFinalExamId] = useState<string>('__new');
  const [billeTitle, setBilleTitle] = useState('Imtixaanka Bille');
  const [finalTitle, setFinalTitle] = useState('Imtixaanka Dambe (Final)');
  const [colMap, setColMap] = useState<Record<number, string>>({});
  const [rowFix, setRowFix] = useState<Record<number, string>>({});

  const classStudents = useMemo(
    () => students.filter((s) => s.classId === classId && s.status === 'Active'),
    [students, classId]
  );
  const classSubs = useMemo(() => getSubjectsForClass(subjects, classes, classId, { includeUnassigned: false }), [subjects, classes, classId]);

  const parsed = useMemo(() => {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return null;
    const header = splitLine(lines[0]);
    const rows = lines.slice(1).map((l) => splitLine(l));
    return { header, rows };
  }, [text]);

  // Tiirarka -> maadooyinka (si toos ah, waana la beddeli karaa)
  const autoCols = useMemo(() => {
    const m: Record<number, string> = {};
    parsed?.header.forEach((h, i) => {
      if (i === 0) return;
      m[i] = matchSubject(h, classSubs);
    });
    return m;
  }, [parsed, classSubs]);
  const colSubject = (i: number) => (colMap[i] !== undefined ? colMap[i] : autoCols[i] || '');

  const billeMax = Math.round((sourceMax * billePct) / 100);
  const finalMax = sourceMax - billeMax;

  const preview = useMemo(() => {
    if (!parsed) return [];
    return parsed.rows.map((cols, r) => {
      const name = cols[0] || '';
      const fixed = rowFix[r];
      const student = fixed ? classStudents.find((s) => s.id === fixed) || null : matchStudent(name, classStudents);
      const scores = parsed.header.slice(1).map((_, k) => {
        const raw = cols[k + 1];
        if (raw === undefined || raw === '') return null;
        const v = Number(raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
        return Number.isFinite(v) ? Math.max(0, Math.min(sourceMax, v)) : null;
      });
      return { r, name, student, scores };
    });
  }, [parsed, rowFix, classStudents, sourceMax]);

  const dupStudents = useMemo(() => {
    const c = new Map<string, number>();
    preview.forEach((p) => p.student && c.set(p.student.id, (c.get(p.student.id) || 0) + 1));
    return new Set([...c.entries()].filter(([, n]) => n > 1).map(([id]) => id));
  }, [preview]);

  const unmatched = preview.filter((p) => !p.student).length;
  const unmappedCols = parsed ? parsed.header.slice(1).filter((_, k) => !colSubject(k + 1)).length : 0;

  const grade = (score: number, max: number) => {
    const s = max > 0 ? (score / max) * 100 : 0;
    if (s >= 95) return 'A+';
    if (s >= 85) return 'A';
    if (s >= 75) return 'B+';
    if (s >= 65) return 'B';
    if (s >= 55) return 'C+';
    if (s >= 50) return 'C';
    if (s >= 40) return 'D';
    return 'F';
  };

  const split = (score: number) => {
    const b = Math.round((score * billePct) / 100);
    return { b, f: Math.round((score - b) * 10) / 10 };
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      setText(String(reader.result || '').replace(/^﻿/, ''));
      setColMap({});
      setRowFix({});
    };
    reader.readAsText(f, 'utf-8');
  };

  const commit = () => {
    if (!parsed) return;
    const year = exams[0]?.academicYear || '2026-2027';
    const today = new Date().toISOString().slice(0, 10);
    const toCreate: { key: 'b' | 'f'; title: string; term: string; max: number }[] = [];
    if (billeExamId === '__new') toCreate.push({ key: 'b', title: billeTitle.trim() || 'Imtixaanka Bille', term: 'Month', max: billeMax });
    if (finalExamId === '__new') toCreate.push({ key: 'f', title: finalTitle.trim() || 'Imtixaanka Dambe', term: 'Final Term', max: finalMax });
    const ids = addExams(
      toCreate.map((x) => ({
        title: x.title,
        term: x.term,
        academicYear: year,
        startDate: today,
        endDate: today,
        status: 'Published',
        maxMarks: x.max,
      }))
    );
    const bId = billeExamId === '__new' ? ids[toCreate.findIndex((x) => x.key === 'b')] : billeExamId;
    const fId = finalExamId === '__new' ? ids[toCreate.findIndex((x) => x.key === 'f')] : finalExamId;
    if (!bId || !fId || bId === fId) {
      showToast('Dooro laba imtixaan oo kala duwan (Bille iyo Final).');
      return;
    }
    // Imtixaannada jira: buundada ugu sarraysa ku hagaaji (20 / 80)
    if (billeExamId !== '__new') {
      const ex = exams.find((e) => e.id === bId);
      if (ex && ex.maxMarks !== billeMax) updateExam(bId, { maxMarks: billeMax });
    }
    if (finalExamId !== '__new') {
      const ex = exams.find((e) => e.id === fId);
      if (ex && ex.maxMarks !== finalMax) updateExam(fId, { maxMarks: finalMax });
    }

    const stamp = Date.now().toString(36).toUpperCase();
    const out: ExamMark[] = [];
    let n = 0;
    preview.forEach((p) => {
      if (!p.student || dupStudents.has(p.student.id)) return;
      p.scores.forEach((score, k) => {
        const subjectId = colSubject(k + 1);
        if (score === null || !subjectId) return;
        const { b, f } = split(score);
        out.push({
          id: `MRK-SPL-${stamp}-${++n}`,
          examId: bId,
          studentId: p.student!.id,
          subjectId,
          marksObtained: b,
          maxMarks: billeMax,
          grade: grade(b, billeMax),
          remarks: autoRemark(b, billeMax),
        });
        out.push({
          id: `MRK-SPL-${stamp}-${++n}`,
          examId: fId,
          studentId: p.student!.id,
          subjectId,
          marksObtained: f,
          maxMarks: finalMax,
          grade: grade(f, finalMax),
          remarks: autoRemark(f, finalMax),
        });
      });
    });
    if (out.length === 0) {
      showToast('Wax buundo ah lama keydin: hubi ardayda iyo maadooyinka.');
      return;
    }
    saveMarksBatch(out);
    showToast(`${out.length / 2} buundo ayaa loo kala qaybiyay Bille (${billeMax}) iyo Final (${finalMax}).`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-start justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-6xl w-full border border-slate-200 dark:border-slate-800 text-xs my-6">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="font-bold text-sm flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <Scissors className="w-4 h-4 text-[#005A51]" /> Soo geli natiijo · u kala jabi Bille iyo Final
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid lg:grid-cols-[320px_1fr] gap-5">
          <div className="space-y-3">
            <label className="block">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Fasalka</span>
              <select
                value={classId}
                onChange={(e) => {
                  setClassId(e.target.value);
                  setRowFix({});
                  setColMap({});
                }}
                className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.section}) · {c.shift || 'Subax'}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Warqadda waa ka</span>
                <input
                  type="number"
                  min={1}
                  value={sourceMax}
                  onChange={(e) => setSourceMax(Math.max(1, Number(e.target.value) || 100))}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Bille %</span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={billePct}
                  onChange={(e) => setBillePct(Math.max(1, Math.min(99, Number(e.target.value) || 20)))}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                />
              </label>
            </div>
            <p className="px-3 py-2 rounded-lg bg-teal-50 dark:bg-teal-900/30 text-teal-900 dark:text-teal-200">
              Bille = <strong>{billeMax}</strong> · Final = <strong>{finalMax}</strong> · Isugeyn = <strong>{sourceMax}</strong>
              <br />
              Tusaale: 95 → Bille {split(95).b} + Final {split(95).f}
            </p>
            {[
              { label: 'Imtixaanka Bille', val: billeExamId, set: setBilleExamId, title: billeTitle, setTitle: setBilleTitle },
              { label: 'Imtixaanka Final', val: finalExamId, set: setFinalExamId, title: finalTitle, setTitle: setFinalTitle },
            ].map((x) => (
              <label key={x.label} className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">{x.label}</span>
                <select
                  value={x.val}
                  onChange={(e) => x.set(e.target.value)}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                >
                  <option value="__new">+ Samee imtixaan cusub</option>
                  {exams.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title} ({e.term})
                    </option>
                  ))}
                </select>
                {x.val === '__new' && (
                  <input
                    value={x.title}
                    onChange={(e) => x.setTitle(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                  />
                )}
              </label>
            ))}
            <div className="space-y-1.5">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Xogta (CSV / Excel)</span>
              <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 cursor-pointer hover:border-[#005A51]">
                <Upload className="w-4 h-4 text-[#005A51]" /> Dooro fayl CSV
                <input type="file" accept=".csv,.txt,text/csv" onChange={handleFile} className="hidden" />
              </label>
              <textarea
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setRowFix({});
                }}
                rows={6}
                dir="auto"
                placeholder={'الاسم,القرآن,العربية\nليلي محمد جامع,80,75'}
                className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg font-mono-numbers"
              />
              <p className="text-[11px] text-slate-500">Safka 1: magaca + maadooyinka. Safafka kale: magaca ardayga iyo buundooyinka (ka {sourceMax}).</p>
            </div>
          </div>

          <div className="space-y-3 min-w-0">
            {!parsed ? (
              <div className="h-full min-h-[200px] flex items-center justify-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                Soo geli xogta si aad u aragto hordhaca.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <span className={`inline-flex items-center gap-1 font-semibold ${unmatched ? 'text-amber-700' : 'text-emerald-700'}`}>
                    {unmatched ? <AlertTriangle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    {preview.length - unmatched}/{preview.length} arday la aqoonsaday
                  </span>
                  {unmappedCols > 0 && <span className="text-red-600 font-semibold">{unmappedCols} tiir maado looma xirin</span>}
                  {dupStudents.size > 0 && <span className="text-red-600 font-semibold">{dupStudents.size} arday laba jeer ayay ku jiraan</span>}
                </div>
                <div className="overflow-auto max-h-[60vh] border border-slate-200 dark:border-slate-700 rounded-lg">
                  <table className="w-full border-collapse text-[11px]">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 z-10">
                      <tr>
                        <th className="px-2 py-2 text-right border-b border-slate-200 dark:border-slate-700">Magaca (warqadda)</th>
                        <th className="px-2 py-2 text-left border-b border-slate-200 dark:border-slate-700">Ardayga nidaamka</th>
                        {parsed.header.slice(1).map((h, k) => (
                          <th key={k} className="px-2 py-1.5 border-b border-slate-200 dark:border-slate-700 min-w-[130px]">
                            <div className="font-arabic">{h}</div>
                            <select
                              value={colSubject(k + 1)}
                              onChange={(e) => setColMap({ ...colMap, [k + 1]: e.target.value })}
                              className={`mt-1 w-full px-1 py-0.5 border rounded text-[10px] dark:bg-slate-900 ${colSubject(k + 1) ? 'border-slate-300 dark:border-slate-700' : 'border-red-400'}`}
                            >
                              <option value="">— Dooro maado —</option>
                              {classSubs.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.nameSomali} · {s.nameArabic}
                                </option>
                              ))}
                            </select>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.map((p) => (
                        <tr key={p.r} className={`border-b border-slate-100 dark:border-slate-800 ${!p.student || (p.student && dupStudents.has(p.student.id)) ? 'bg-amber-50/70 dark:bg-amber-900/10' : ''}`}>
                          <td dir="rtl" className="px-2 py-1.5 font-arabic whitespace-nowrap">{p.name}</td>
                          <td className="px-2 py-1">
                            <select
                              value={p.student?.id || ''}
                              onChange={(e) => setRowFix({ ...rowFix, [p.r]: e.target.value })}
                              className={`w-full max-w-[220px] px-1 py-0.5 border rounded text-[11px] dark:bg-slate-900 ${p.student ? 'border-slate-200 dark:border-slate-700' : 'border-amber-500'}`}
                            >
                              <option value="">— Lama aqoonsan: dooro —</option>
                              {classStudents.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.fullName}
                                  {s.arabicName ? ` · ${s.arabicName}` : ''}
                                </option>
                              ))}
                            </select>
                          </td>
                          {p.scores.map((sc, k) => (
                            <td key={k} className="px-2 py-1 text-center font-mono-numbers">
                              {sc === null ? (
                                <span className="text-slate-300">—</span>
                              ) : (
                                <span>
                                  <strong>{sc}</strong>
                                  <span className="text-slate-400"> = </span>
                                  <span className="text-amber-700">{split(sc).b}</span>
                                  <span className="text-slate-400"> + </span>
                                  <span className="text-[#005A51]">{split(sc).f}</span>
                                </span>
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-slate-500">
                  Midabka: <span className="text-amber-700 font-semibold">Bille</span> + <span className="text-[#005A51] font-semibold">Final</span>. Safafka jaalaha ah lama keydinayo ilaa ardayga la doorto.
                </p>
              </>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 px-5 py-3 border-t border-slate-100 dark:border-slate-800">
          <button onClick={onClose} className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-lg">
            Ka noqo
          </button>
          <button
            onClick={commit}
            disabled={!parsed || preview.every((p) => !p.student)}
            className="px-4 py-1.5 font-bold text-white bg-[#005A51] hover:bg-[#004841] rounded-lg disabled:opacity-40"
          >
            Keydi labada imtixaan
          </button>
        </div>
      </div>
    </div>
  );
};
