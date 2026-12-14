import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { getSubjectsForClass } from '../../utils/classSubjects';
import { Subject, TimetableSlot, StudyShift } from '../../types';
import { DEFAULT_TIMETABLE_CONFIG } from '../../utils/timetableGenerator';
import { X, Upload } from 'lucide-react';

/**
 * Soo geli jadwal diyaarsan (CSV): classId, day, period, subject, teacher
 *  - day: Sabti/Axad/Isniin/Talaado/Arbaco/Khamiis ama Carabi (السبت ...)
 *  - subject: magaca Carabiga ama Soomaaliga ee maadada (haddii fasalka aanu lahayn, waa la abuurayaa)
 *  - teacher: TCH-xx ama magaca macallinka (bannaan = macallin la'aan)
 * Fasallada faylka ku jira jadwalkoodii hore waa la beddelayaa; kuwa kale sidooda ayay ahaanayaan.
 */

const DAY_MAP: Record<string, TimetableSlot['day']> = {
  sabti: 'Sabti', 'السبت': 'Sabti',
  axad: 'Axad', 'الأحد': 'Axad', 'الاحد': 'Axad',
  isniin: 'Isniin', 'الاثنين': 'Isniin', 'الإثنين': 'Isniin',
  talaado: 'Talaado', 'الثلاثاء': 'Talaado', 'الثلثاء': 'Talaado',
  arbaco: 'Arbaco', 'الأربعاء': 'Arbaco', 'الاربعاء': 'Arbaco',
  khamiis: 'Khamiis', 'الخميس': 'Khamiis',
};

const SOMALI: Record<string, string> = {
  'القران': "Qur'aan", 'الجغرافيا': 'Juqraafi', 'مصطلحالحديث': 'Mustalaxul Xadiis', 'التوحيد': 'Towxiid',
  'الحساب': 'Xisaab', 'الصومال': 'Af-Soomaali', 'الاملاء': 'Hingaad', 'english': 'English', 'اللغهالعربيه': 'Luqadda Carabiga',
  'الفقه': 'Fiqi', 'الحديث': 'Xadiis', 'السيره': 'Siirada', 'العقيده': 'Caqiido', 'النحو': 'Naxw', 'التفسير': 'Tafsiir', 'الصرف': 'Sarf',
};

export const normAr = (s: string) =>
  (s || '')
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, '')
    .trim();

const sameSubject = (a: string, b: string) => {
  const x = normAr(a);
  const y = normAr(b);
  return !!x && !!y && (x === y || x.startsWith(y) || y.startsWith(x));
};

export const TimetableImport: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { allClasses, subjects, teachers, timetable, replaceTimetable, saveSubjectsBulk, timetableConfig, saveTimetableConfig, showToast } = useApp();
  const [text, setText] = useState('');

  const parsed = useMemo(() => {
    const errors: string[] = [];
    const rows: { classId: string; day: TimetableSlot['day']; period: number; subject: string; teacherId: string; teacherName: string }[] = [];
    text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((line, i) => {
        const cells = line.split(/\t|,|;/).map((c) => c.trim());
        if (i === 0 && /class/i.test(cells[0])) return;
        const [classId, dayRaw, periodRaw, subject, teacherRaw = ''] = cells;
        const cls = allClasses.find((c) => c.id === classId);
        const day = DAY_MAP[(dayRaw || '').toLowerCase()] || DAY_MAP[dayRaw || ''];
        const period = Number(periodRaw);
        if (!cls) return errors.push(`Saf ${i + 1}: fasal lama helin (${classId})`);
        if (!day) return errors.push(`Saf ${i + 1}: maalin khaldan (${dayRaw})`);
        if (!period || period < 1 || period > 8) return errors.push(`Saf ${i + 1}: xiisad khaldan (${periodRaw})`);
        if (!subject) return errors.push(`Saf ${i + 1}: maado ma jirto`);
        let teacherId = '';
        if (teacherRaw) {
          const t =
            teachers.find((x) => x.id.toLowerCase() === teacherRaw.toLowerCase()) ||
            teachers.find((x) => x.fullName.toLowerCase().includes(teacherRaw.toLowerCase()) || (x.arabicName || '').includes(teacherRaw));
          teacherId = t?.id || '';
        }
        rows.push({ classId, day, period, subject, teacherId, teacherName: teacherId ? '' : teacherRaw });
      });
    return { rows, errors };
  }, [text, allClasses, teachers]);

  const doImport = () => {
    const { rows } = parsed;
    if (rows.length === 0) return;
    const cfg = timetableConfig || DEFAULT_TIMETABLE_CONFIG;
    let nextSubjects: Subject[] = [...subjects];
    let created = 0;
    let updated = 0;

    // maado kasta oo fasal kasta: hel ama abuur, macallinka ugu badan + tirada xiisadaha
    const groups = new Map<string, { classId: string; subject: string; teachers: Map<string, number>; count: number }>();
    rows.forEach((r) => {
      const k = `${r.classId}|${normAr(r.subject)}`;
      const g = groups.get(k) || { classId: r.classId, subject: r.subject, teachers: new Map(), count: 0 };
      g.count += 1;
      if (r.teacherId) g.teachers.set(r.teacherId, (g.teachers.get(r.teacherId) || 0) + 1);
      groups.set(k, g);
    });
    const subjectIdFor = new Map<string, string>();
    let seq = 0;
    groups.forEach((g, k) => {
      const topTeacher = Array.from(g.teachers.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
      const own = nextSubjects.filter((s) => s.classId === g.classId);
      const existing =
        own.find((s) => sameSubject(s.nameArabic, g.subject) || sameSubject(s.nameSomali, g.subject)) ||
        getSubjectsForClass(nextSubjects, allClasses, g.classId, { includeUnassigned: false }).find(
          (s) => s.classId === g.classId && (sameSubject(s.nameArabic, g.subject) || sameSubject(s.nameSomali, g.subject))
        );
      if (existing) {
        nextSubjects = nextSubjects.map((s) => (s.id === existing.id ? { ...s, teacherId: topTeacher || s.teacherId, creditHours: g.count } : s));
        subjectIdFor.set(k, existing.id);
        updated++;
      } else {
        const model = nextSubjects.find((s) => sameSubject(s.nameArabic, g.subject) || sameSubject(s.nameSomali, g.subject));
        const id = `SUB-${Date.now().toString(36).toUpperCase()}-${++seq}`;
        nextSubjects.push({
          id,
          code: model?.code || `${(SOMALI[normAr(g.subject)] || g.subject).replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'SUB'}-TT`,
          nameSomali: model?.nameSomali || SOMALI[normAr(g.subject)] || g.subject,
          nameArabic: model?.nameArabic || g.subject,
          classId: g.classId,
          teacherId: topTeacher,
          creditHours: g.count,
          maxMarks: model?.maxMarks || 100,
          passMarks: model?.passMarks || 50,
        });
        subjectIdFor.set(k, id);
        created++;
      }
    });

    const classIds = new Set(rows.map((r) => r.classId));
    const shiftOf = (cid: string) => (allClasses.find((c) => c.id === cid)?.shift || 'Subax') as StudyShift;
    const newSlots: TimetableSlot[] = rows.map((r, i) => ({
      id: `TT-${Date.now().toString(36)}-${i}`,
      day: r.day,
      period: r.period,
      timeRange: cfg.shifts[shiftOf(r.classId)]?.times?.[r.period - 1] || '',
      classId: r.classId,
      subjectId: subjectIdFor.get(`${r.classId}|${normAr(r.subject)}`) || '',
      teacherId: r.teacherId,
      ...(r.teacherName ? { teacherName: r.teacherName } : {}),
      roomNumber: allClasses.find((c) => c.id === r.classId)?.roomNumber || '',
    }));

    // dejinta: maalmaha iyo tirada xiisadaha xilli kasta
    const days = Array.from(new Set([...cfg.days, ...rows.map((r) => r.day)]));
    const order: TimetableSlot['day'][] = ['Sabti', 'Axad', 'Isniin', 'Talaado', 'Arbaco', 'Khamiis'];
    const shifts = { ...cfg.shifts };
    rows.forEach((r) => {
      const sh = shiftOf(r.classId);
      const cur = shifts[sh] || { periods: 0, times: [] };
      if (r.period > cur.periods) shifts[sh] = { periods: r.period, times: [...cur.times, ...Array(r.period - cur.times.length).fill('')].slice(0, r.period) };
    });
    saveTimetableConfig({ ...cfg, days: order.filter((d) => days.includes(d)), shifts });

    saveSubjectsBulk(nextSubjects, 'UPDATE', `Jadwal la soo geliyey: ${created} maado cusub, ${updated} la cusboonaysiiyay`);
    replaceTimetable(
      [...timetable.filter((s) => !classIds.has(s.classId)), ...newSlots],
      `Jadwal la soo geliyey (${newSlots.length} xiisadood, ${classIds.size} fasal)`
    );
    showToast(`Jadwalka waa la soo geliyey: ${newSlots.length} xiisadood · ${created} maado cusub.`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-start justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-2xl w-full border border-slate-200 dark:border-slate-800 text-xs my-10">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Upload className="w-4 h-4" /> Soo geli Jadwal Diyaarsan (CSV)
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-3">
          <p className="text-slate-500">
            Tiirarka: <code>classId, maalin, xiisad, maado, macallin</code>. Tusaale: <code>CLS-02-S,Sabti,1,القرآن,TCH-02</code>. Fasallada faylka ku jira
            jadwalkoodii hore waa la beddelayaa; maadooyinka ka maqan fasalka waa la abuurayaa.
          </p>
          <input
            type="file"
            accept=".csv,.txt"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setText(await f.text());
            }}
          />
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            placeholder="classId,day,period,subject,teacher"
            className="w-full font-mono text-[11px] p-2 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
          />
          <div className="text-[11px]">
            <b>{parsed.rows.length}</b> xiisadood · <b>{new Set(parsed.rows.map((r) => r.classId)).size}</b> fasal
            {parsed.errors.length > 0 && (
              <ul className="mt-1 text-rose-600 list-disc pl-4 max-h-32 overflow-y-auto">
                {parsed.errors.slice(0, 30).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 border-t border-slate-100 dark:border-slate-800">
          <button onClick={onClose} className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-lg">
            Ka noqo
          </button>
          <button
            disabled={parsed.rows.length === 0}
            onClick={doImport}
            className="px-4 py-1.5 font-bold text-white bg-[#005A51] hover:bg-[#00473f] rounded-lg disabled:opacity-40"
          >
            Soo geli ({parsed.rows.length})
          </button>
        </div>
      </div>
    </div>
  );
};
