import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Subject, TimetableSlot, StudyShift, TimetableConfig } from '../../types';
import { ALL_DAYS, shiftOfClass } from '../../utils/timetableGenerator';
import { ParsedTable, guessClasses, guessTeacher, normText, readTimetableFile } from '../../utils/timetableFile';
import { AlertTriangle, CheckCircle2, Upload, X } from 'lucide-react';

/**
 * Hal badhan: PDF, Excel ama Word. Nidaamku wuu akhriyaa, isticmaaluhu wuu hubiyaa fasallada iyo
 * macallimiinta, kaddibna jadwalku wuxuu galaa QABYADA (lama keydiyo ilaa "Keydi" la riixo).
 */

const SOMALI: Record<string, string> = Object.fromEntries(
  Object.entries({
    'القرآن': "Qur'aan", 'علوم القرآن': "Culuumul Qur'aan", 'الجغرافيا': 'Juqraafi', 'مصطلح الحديث': 'Mustalaxul Xadiis', 'التوحيد': 'Towxiid',
    'الحساب': 'Xisaab', 'الصومال': 'Af-Soomaali', 'الإملاء': 'Hingaad', english: 'English', 'اللغة العربية': 'Luqadda Carabiga', 'الفقه': 'Fiqi',
    'أصول الفقه': 'Usuulul Fiqhi', 'الحديث': 'Xadiis', 'السيرة': 'Siirada', 'العقيدة': 'Caqiido', 'النحو': 'Naxw', 'التفسير': 'Tafsiir',
    'الصرف': 'Sarf', 'البلاغة': 'Balaaqa', 'المواريث': 'Mawaariith', 'البحث': 'Cilmi-baaris', 'الأدب': 'Adab',
  }).map(([k, v]) => [normText(k), v])
);

const sameSubject = (a: string, b: string) => {
  const x = normText(a);
  const y = normText(b);
  return !!x && !!y && (x === y || x.startsWith(y) || y.startsWith(x));
};
const exactSubject = (s: Subject, name: string) => normText(s.nameArabic) === normText(name) || normText(s.nameSomali) === normText(name);
const likeSubject = (s: Subject, name: string) => sameSubject(s.nameArabic, name) || sameSubject(s.nameSomali, name);

export interface TimetableImportResult {
  slots: TimetableSlot[];
  classIds: string[];
  subjects: Subject[];
  config: TimetableConfig;
  created: number;
}

interface Props {
  config: TimetableConfig;
  slots: TimetableSlot[];
  subjects: Subject[];
  onApply: (r: TimetableImportResult) => void;
  onClose: () => void;
}

type Who = { teacherId: string; teacherName: string };

export const TimetableImport: React.FC<Props> = ({ config, slots, subjects, onApply, onClose }) => {
  const { classes, teachers, timetable } = useApp();
  const [tables, setTables] = useState<ParsedTable[]>([]);
  const [classMap, setClassMap] = useState<Record<string, string[]>>({});
  const [whoMap, setWhoMap] = useState<Record<string, Who>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const label = (id: string) => {
    const c = classById.get(id);
    return c ? `${c.name}${c.section ? ` (${c.section})` : ''} · ${shiftOfClass(c)}` : id;
  };
  // dadka aan macallin diiwaangashan ahayn laakiin jadwalka hore ku jiray (tusaale maamulaha)
  const otherNames = useMemo(() => [...new Set([...timetable, ...slots].map((s) => (!s.teacherId && s.teacherName) || '').filter(Boolean))] as string[], [timetable, slots]);

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const found: ParsedTable[] = [];
    const bad: string[] = [];
    for (const f of Array.from(files)) {
      try {
        found.push(...(await readTimetableFile(f)).map((t) => ({ ...t, id: `${f.name}|${t.id}` })));
      } catch (e) {
        bad.push(`${f.name}: ${e instanceof Error ? e.message : 'lama akhriyi karo'}`);
      }
    }
    const who: Record<string, Who> = {};
    found.forEach((t) =>
      t.entries.forEach((e) => {
        const k = normText(e.teacher);
        if (k && !who[k]) who[k] = guessTeacher(e.teacher, teachers, otherNames);
      })
    );
    setTables(found);
    setClassMap(Object.fromEntries(found.map((t) => [t.id, guessClasses(t, classes)])));
    setWhoMap(who);
    setErrors(bad);
    setBusy(false);
  };

  const rawName = useMemo(() => {
    const m: Record<string, string> = {};
    tables.forEach((t) => t.entries.forEach((e) => (m[normText(e.teacher)] ||= e.teacher)));
    return m;
  }, [tables]);

  const used = tables.filter((t) => classMap[t.id]?.length);
  const lessonCount = used.reduce((n, t) => n + t.entries.length * classMap[t.id].length, 0);
  const allIds = used.flatMap((t) => classMap[t.id]);
  const doubled = [...new Set(allIds.filter((id, i) => allIds.indexOf(id) !== i))];

  const clashes = useMemo(() => {
    const seen = new Map<string, { t: string; cls: string }[]>();
    used.forEach((t) => {
      const sh = shiftOfClass(classById.get(classMap[t.id][0]));
      t.entries.forEach((e) => {
        const w = whoMap[normText(e.teacher)];
        const key = w?.teacherId || w?.teacherName;
        if (!key) return;
        const k = `${key}|${sh}|${e.day}|${e.period}`;
        seen.set(k, [...(seen.get(k) || []), { t: t.id, cls: t.title }]);
      });
    });
    return [...seen.entries()]
      .filter(([, v]) => v.length > 1)
      .map(([k, v]) => {
        const [id, sh, day, p] = k.split('|');
        return `${teachers.find((x) => x.id === id)?.fullName || id}: ${day}, xiisadda ${p}aad (${sh}) — ${v.map((x) => x.cls).join(' & ')}`;
      });
  }, [used, classMap, whoMap, classById, teachers]);

  const apply = () => {
    let next: Subject[] = [...subjects];
    let created = 0;
    const out: TimetableSlot[] = [];
    const stamp = Date.now().toString(36).toUpperCase();
    const shifts = { ...config.shifts };
    const days = new Set(config.days);

    used.forEach((t) =>
      classMap[t.id].forEach((classId) => {
        const cls = classById.get(classId);
        const sh = shiftOfClass(cls) as StudyShift;
        // maado kasta: hel tan fasalka, haddii kale abuur
        const groups = new Map<string, { name: string; count: number; who: Map<string, number> }>();
        t.entries.forEach((e) => {
          const k = normText(e.subject);
          const g = groups.get(k) || { name: e.subject, count: 0, who: new Map() };
          g.count += 1;
          const id = whoMap[normText(e.teacher)]?.teacherId;
          if (id) g.who.set(id, (g.who.get(id) || 0) + 1);
          groups.set(k, g);
        });
        const idFor = new Map<string, string>();
        groups.forEach((g, k) => {
          const top = [...g.who.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
          const own = next.filter((s) => s.classId === classId && ![...idFor.values()].includes(s.id));
          const hit = own.find((s) => exactSubject(s, g.name)) || own.find((s) => likeSubject(s, g.name));
          if (hit) {
            next = next.map((s) => (s.id === hit.id ? { ...s, teacherId: top || s.teacherId, creditHours: g.count } : s));
            idFor.set(k, hit.id);
            return;
          }
          const model = next.find((s) => exactSubject(s, g.name)) || next.find((s) => likeSubject(s, g.name));
          const somali = model?.nameSomali || SOMALI[k] || g.name;
          const id = `SUB-${stamp}-${++created}`;
          next.push({
            id,
            code: model?.code || `${somali.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'SUB'}-TT`,
            nameSomali: somali,
            nameArabic: model?.nameArabic || g.name,
            classId,
            teacherId: top,
            creditHours: g.count,
            maxMarks: model?.maxMarks || 100,
            passMarks: model?.passMarks || 50,
          });
          idFor.set(k, id);
        });
        t.entries.forEach((e) => {
          const subjectId = idFor.get(normText(e.subject)) || '';
          const who = whoMap[normText(e.teacher)] || { teacherId: '', teacherName: '' };
          const fallback = e.teacher ? '' : next.find((s) => s.id === subjectId)?.teacherId || '';
          days.add(e.day);
          const cur = shifts[sh] || { periods: 0, times: [] };
          if (e.period > cur.periods) {
            shifts[sh] = { periods: e.period, times: Array.from({ length: e.period }, (_, i) => cur.times[i] || '') };
          }
          out.push({
            id: `TT-${stamp}-${out.length}`,
            day: e.day,
            period: e.period,
            timeRange: shifts[sh]?.times[e.period - 1] || '',
            classId,
            subjectId,
            teacherId: who.teacherId || fallback,
            ...(who.teacherName ? { teacherName: who.teacherName } : {}),
            roomNumber: cls?.roomNumber || '',
          });
        });
      })
    );
    onApply({ slots: out, classIds: allIds, subjects: next, config: { ...config, days: ALL_DAYS.filter((d) => days.has(d)), shifts }, created });
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-start justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Soo geli jadwal"
        className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-3xl w-full border border-slate-200 dark:border-slate-800 text-xs my-6 text-slate-700 dark:text-slate-200"
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Upload className="w-4 h-4" /> Soo geli jadwal (PDF, Excel, Word)
          </h3>
          <button onClick={onClose} aria-label="Xir" className="text-slate-400 hover:text-slate-700 p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <label className="flex flex-col items-center justify-center gap-1 px-4 py-6 rounded-xl border-2 border-dashed border-teal-300 dark:border-teal-800 bg-teal-50/50 dark:bg-teal-950/20 cursor-pointer text-center hover:bg-teal-50 focus-within:ring-2 focus-within:ring-[#005A51]">
            <span className="font-bold text-[#005A51] dark:text-teal-300 text-sm">{busy ? 'Faylka waa la akhrinayaa…' : 'Dooro faylka jadwalka'}</span>
            <span className="text-slate-500">.pdf, .xlsx, .docx · dhowr fayl hal mar waa la dooran karaa</span>
            <input
              type="file"
              multiple
              disabled={busy}
              accept=".pdf,.xlsx,.xls,.docx,.doc,.csv,.txt"
              className="sr-only"
              onChange={(e) => {
                handleFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>

          {errors.length > 0 && (
            <ul role="alert" className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 space-y-1">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}

          {tables.length > 0 && (
            <>
              <section>
                <h4 className="font-bold text-slate-900 dark:text-slate-100 mb-2">1. Fasallada</h4>
                <div className="space-y-2">
                  {tables.map((t) => {
                    const ids = classMap[t.id] || [];
                    const options = [...classes].sort((a, b) => Number(shiftOfClass(b) === t.shiftHint) - Number(shiftOfClass(a) === t.shiftHint));
                    return (
                      <div key={t.id} className={`p-2.5 rounded-lg border ${ids.length ? 'border-slate-200 dark:border-slate-700' : 'border-amber-300 bg-amber-50 dark:bg-amber-950/30'}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold" dir="auto">{t.title}</span>
                          <span className="text-slate-500 shrink-0">{t.entries.length} xiisadood</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          {ids.map((id) => (
                            <span key={id} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-[#005A51] dark:text-teal-300 font-semibold">
                              {label(id)}
                              <button
                                type="button"
                                aria-label={`Ka saar ${label(id)}`}
                                onClick={() => setClassMap({ ...classMap, [t.id]: ids.filter((x) => x !== id) })}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                          <select
                            value=""
                            aria-label={`Fasalka ${t.title}`}
                            onChange={(e) => e.target.value && setClassMap({ ...classMap, [t.id]: [...new Set([...ids, e.target.value])] })}
                            className="px-2 py-1 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded max-w-full"
                          >
                            <option value="">{ids.length ? '+ fasal kale' : 'Dooro fasalka…'}</option>
                            {options.map((c) => (
                              <option key={c.id} value={c.id}>
                                {label(c.id)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {doubled.length > 0 && (
                  <p role="alert" className="mt-2 text-rose-600 font-semibold">
                    Laba shax ayaa isku fasal loo doortay: {doubled.map(label).join(', ')}. Mid ka saar.
                  </p>
                )}
              </section>

              <section>
                <h4 className="font-bold text-slate-900 dark:text-slate-100 mb-2">2. Macallimiinta</h4>
                <div className="grid sm:grid-cols-2 gap-2">
                  {Object.entries(whoMap).map(([k, w]) => {
                    const value = w.teacherId ? `id:${w.teacherId}` : `n:${w.teacherName}`;
                    const raw = rawName[k] || k;
                    const known = w.teacherId || otherNames.includes(w.teacherName);
                    return (
                      <label key={k} className="flex items-center gap-2">
                        <span className="w-20 shrink-0 font-semibold truncate" dir="auto" title={raw}>{raw}</span>
                        <select
                          value={value}
                          onChange={(e) => {
                            const v = e.target.value;
                            setWhoMap({ ...whoMap, [k]: v.startsWith('id:') ? { teacherId: v.slice(3), teacherName: '' } : { teacherId: '', teacherName: v.slice(2) } });
                          }}
                          className={`flex-1 min-w-0 px-2 py-1.5 border rounded dark:bg-slate-800 ${known ? 'border-slate-300 dark:border-slate-700' : 'border-amber-400 bg-amber-50 dark:bg-amber-950/30'}`}
                        >
                          {teachers.map((t) => (
                            <option key={t.id} value={`id:${t.id}`}>
                              {t.fullName}
                            </option>
                          ))}
                          {[...new Set([...otherNames, raw])].map((n) => (
                            <option key={n} value={`n:${n}`}>
                              {n} (diiwaanka kuma jiro)
                            </option>
                          ))}
                        </select>
                      </label>
                    );
                  })}
                </div>
              </section>

              <section className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                {clashes.length === 0 ? (
                  <p className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-4 h-4" /> Isku-dhac kuma jiro faylka.
                  </p>
                ) : (
                  <>
                    <p className="flex items-center gap-1.5 text-rose-600 font-semibold">
                      <AlertTriangle className="w-4 h-4" /> {clashes.length} isku-dhac oo macallin
                    </p>
                    <ul className="mt-1 ml-5 list-disc space-y-0.5">
                      {clashes.map((c) => (
                        <li key={c} dir="auto">{c}</li>
                      ))}
                    </ul>
                    <p className="mt-1 text-slate-500">Waa la soo gelin karaa; qabyada ayay casaan kaga muuqan doonaan si aad u saxdo.</p>
                  </>
                )}
              </section>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-slate-100 dark:border-slate-800">
          <span className="text-slate-500">
            {lessonCount > 0 ? 'Jadwalkii hore ee fasalladan waa la beddelayaa marka aad Keydi riixdo.' : 'Waxba lama keydiyo ilaa aad Keydi riixdo.'}
          </span>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-3 py-2 min-h-[40px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg">
              Ka noqo
            </button>
            <button
              disabled={lessonCount === 0 || doubled.length > 0}
              onClick={apply}
              className="px-4 py-2 min-h-[40px] font-bold text-white bg-[#005A51] hover:bg-[#00473f] rounded-lg disabled:opacity-40"
            >
              Geli qabyada ({lessonCount})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
