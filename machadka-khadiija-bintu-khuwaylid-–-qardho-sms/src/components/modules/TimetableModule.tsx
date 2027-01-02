/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { schoolBrand } from '../../utils/schoolBrand';
import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { TimetableImport, TimetableImportResult } from './TimetableImport';
import { time12 } from '../../utils/lessonTime';
import { buildTimes, downloadTimetableExcel } from '../../utils/timetableTemplate';
import { SchoolClass, StudyShift, Subject, TimetableConfig, TimetableSlot } from '../../types';
import {
  ALL_DAYS,
  DEFAULT_TIMETABLE_CONFIG,
  Day,
  Lesson,
  buildLessons,
  generateTimetable,
  shiftOfClass,
} from '../../utils/timetableGenerator';
import {
  Wand2,
  Save,
  Printer,
  Trash2,
  Settings2,
  LayoutGrid,
  School,
  User,
  ListChecks,
  AlertTriangle,
  CheckCircle2,
  Sun,
  Sunset,
  Moon,
  Undo2,
  Upload,
  Download,
  X,
  Lock,
} from 'lucide-react';

type View = 'whole' | 'class' | 'teacher' | 'check' | 'settings';
type Picked = { kind: 'slot'; slotId: string } | { kind: 'lesson'; subjectId: string } | null;

const SHIFTS: { key: StudyShift; label: string; icon: React.ElementType }[] = [
  { key: 'Subax', label: 'Subax', icon: Sun },
  { key: 'Galab', label: 'Galab', icon: Sunset },
  { key: 'Habeen', label: 'Habeenlay', icon: Moon },
];

// Midabbo dhalaalaya sida aSc, maado kasta midab gaar ah
const PALETTE = [
  '#E53935', '#43A047', '#1E88E5', '#F06292', '#FB8C00', '#8E24AA', '#00897B', '#C0CA33',
  '#3949AB', '#6D4C41', '#00ACC1', '#D81B60', '#7CB342', '#5E35B1', '#F4511E', '#546E7A',
];
const DAY_AR: Record<string, string> = {
  Sabti: 'السبت', Axad: 'الأحد', Isniin: 'الاثنين', Talaado: 'الثلاثاء', Arbaco: 'الأربعاء', Khamiis: 'الخميس',
};
const LIGHT = new Set(['#C0CA33', '#7CB342', '#F06292', '#FB8C00']);
const norm = (v: string | undefined) => (v || '').replace(/\s+/g, ' ').trim().toLowerCase();
const colorFor = (name: string) => {
  let h = 0;
  for (const ch of norm(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
};
const shortName = (s?: Subject) => {
  if (!s) return '?';
  const code = (s.code || '').split('-')[0];
  if (code && code.length <= 4) return code;
  return s.nameSomali.slice(0, 4);
};
const classLabel = (c?: SchoolClass) => (c ? `${c.name}${c.section ? ` (${c.section})` : ''}` : '—');

export const TimetableModule: React.FC = () => {
  const {
    timetable,
    replaceTimetable,
    timetableConfig,
    saveTimetableConfig,
    saveSubjectsBulk,
    classes,
    subjects: savedSubjects,
    teachers,
    settings,
    currentRole,
    currentUser,
    showToast,
    navigationIntent,
    clearNavigationIntent,
  } = useApp();

  const canEdit = currentRole === 'Super Admin' || currentRole === 'Administrator' || currentRole === 'Academic Manager';
  const isTeacherUser = currentRole === 'Teacher';
  // Jadwal la soo geliyey oo aan weli la keydin: maadooyinka iyo dejinta cusub way la socdaan qabyada
  const [pending, setPending] = useState<(TimetableImportResult & { before: TimetableSlot[] }) | null>(null);
  const subjects = pending?.subjects || savedSubjects;
  const config: TimetableConfig = pending?.config || timetableConfig || DEFAULT_TIMETABLE_CONFIG;

  const [view, setView] = useState<View>(isTeacherUser ? 'teacher' : 'whole');
  const [shift, setShift] = useState<StudyShift>('Subax');
  const [draft, setDraft] = useState<TimetableSlot[]>(timetable);
  const [dirty, setDirty] = useState(false);
  const [history, setHistory] = useState<TimetableSlot[][]>([]);
  const [picked, setPicked] = useState<Picked>(null);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(
    (isTeacherUser && currentUser?.linkedTeacherId) || teachers[0]?.id || ''
  );
  const [generating, setGenerating] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [lastUnplaced, setLastUnplaced] = useState<{ lesson: Lesson; missing: number }[] | null>(null);
  const [cfgDraft, setCfgDraft] = useState<TimetableConfig>(config);
  const [quick, setQuick] = useState<Partial<Record<StudyShift, { start: string; minutes: string }>>>({});

  useEffect(() => {
    if (!dirty) setDraft(timetable);
  }, [timetable, dirty]);
  useEffect(() => setCfgDraft(config), [timetableConfig, pending]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (navigationIntent?.module !== 'timetable') return;
    if (navigationIntent.tab === 'teacher') setView('teacher');
    else if (navigationIntent.tab === 'class') setView('class');
    clearNavigationIntent();
  }, [navigationIntent, clearNavigationIntent]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPicked(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const teacherById = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const lessons = useMemo(() => buildLessons(subjects, classes), [subjects, classes]);

  const shiftClasses = useMemo(
    () =>
      classes
        .filter((c) => shiftOfClass(c) === shift)
        .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
    [classes, shift]
  );
  useEffect(() => {
    if (!shiftClasses.some((c) => c.id === selectedClassId)) setSelectedClassId(shiftClasses[0]?.id || '');
  }, [shiftClasses, selectedClassId]);

  const periodsOf = (sh: StudyShift) => config.shifts[sh]?.periods || 0;
  const timesOf = (sh: StudyShift) => config.shifts[sh]?.times || [];

  // ---- Indexes ----
  const slotAt = useMemo(() => {
    const m = new Map<string, TimetableSlot>();
    draft.forEach((s) => m.set(`${s.classId}|${s.day}|${s.period}`, s));
    return m;
  }, [draft]);

  const conflicts = useMemo(() => {
    const teacherMap = new Map<string, TimetableSlot[]>();
    const classMap = new Map<string, TimetableSlot[]>();
    draft.forEach((s) => {
      const sh = shiftOfClass(classById.get(s.classId));
      if (s.teacherId) {
        const k = `${s.teacherId}|${sh}|${s.day}|${s.period}`;
        teacherMap.set(k, [...(teacherMap.get(k) || []), s]);
      }
      const ck = `${s.classId}|${s.day}|${s.period}`;
      classMap.set(ck, [...(classMap.get(ck) || []), s]);
    });
    const bad = new Set<string>();
    const list: string[] = [];
    teacherMap.forEach((arr) => {
      // Fasal isku-dhafan (tusaale الحضانة + الصف الثالث): isla macallin, isla maado, isla waqti -> ma aha isku-dhac
      const subjKey = (s: TimetableSlot) => {
        const sub = subjectById.get(s.subjectId);
        return (sub?.nameArabic || sub?.nameSomali || s.subjectId).replace(/[إأآ]/g, 'ا').replace(/\s+/g, '');
      };
      const combined = arr.length > 1 && new Set(arr.map(subjKey)).size === 1 && new Set(arr.map((s) => s.classId)).size === arr.length;
      if (arr.length > 1 && !combined) {
        arr.forEach((s) => bad.add(s.id));
        const t = teacherById.get(arr[0].teacherId);
        list.push(
          `${t?.fullName || 'Macallin'}: ${arr[0].day} cashar ${arr[0].period} — ${arr.map((s) => classLabel(classById.get(s.classId))).join(' & ')}`
        );
      }
    });
    classMap.forEach((arr) => {
      if (arr.length > 1) {
        arr.forEach((s) => bad.add(s.id));
        list.push(`${classLabel(classById.get(arr[0].classId))}: ${arr[0].day} cashar ${arr[0].period} — laba maado`);
      }
    });
    return { bad, list };
  }, [draft, classById, teacherById, subjectById]);

  const placedCount = useMemo(() => {
    const m = new Map<string, number>();
    draft.forEach((s) => m.set(`${s.classId}|${s.subjectId}`, (m.get(`${s.classId}|${s.subjectId}`) || 0) + 1));
    return m;
  }, [draft]);

  const remainingFor = (l: Lesson) => l.count - (placedCount.get(`${l.classId}|${l.subjectId}`) || 0);

  // ---- Editing ----
  const commit = (next: TimetableSlot[]) => {
    setHistory((h) => [...h.slice(-30), draft]);
    setDraft(next);
    setDirty(true);
  };
  const undo = () => {
    setHistory((h) => {
      if (h.length === 0) return h;
      if (pending && h[h.length - 1] === pending.before) setPending(null);
      setDraft(h[h.length - 1]);
      setDirty(true);
      return h.slice(0, -1);
    });
  };

  const teacherBusyAt = (teacherId: string, sh: StudyShift, day: Day, period: number, ignoreId?: string) =>
    !!teacherId &&
    draft.find(
      (s) =>
        s.id !== ignoreId &&
        s.teacherId === teacherId &&
        s.day === day &&
        s.period === period &&
        shiftOfClass(classById.get(s.classId)) === sh
    );

  const placeAt = (classId: string, day: Day, period: number) => {
    if (!canEdit || !picked) return;
    const cls = classById.get(classId);
    const sh = shiftOfClass(cls);
    const occupant = slotAt.get(`${classId}|${day}|${period}`);

    if (picked.kind === 'lesson') {
      const subj = subjectById.get(picked.subjectId);
      if (!subj || subj.classId !== classId) {
        showToast('Casharkan waa fasal kale. Dooro unugga fasalkiisa.');
        return;
      }
      if (occupant) {
        showToast('Goobtan cashar kale ayaa ku jira. Marka hore ka saar ama dooro goob bannaan.');
        return;
      }
      const busy = teacherBusyAt(subj.teacherId, sh, day, period);
      if (busy) {
        showToast(`Isku-dhac: ${teacherById.get(subj.teacherId)?.fullName} wuxuu xilligan ku jiraa ${classLabel(classById.get(busy.classId))}.`);
        return;
      }
      commit([
        ...draft,
        {
          id: `TT-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000)}`,
          day,
          period,
          timeRange: timesOf(sh)[period - 1] || '',
          classId,
          subjectId: subj.id,
          teacherId: subj.teacherId,
          roomNumber: cls?.roomNumber || '',
        },
      ]);
      const l = lessons.find((x) => x.subjectId === subj.id);
      if (!l || remainingFor(l) <= 1) setPicked(null);
      return;
    }

    // Guuri cashar jira (haddii goobtu buuxdo: is-dhaafsi)
    const moving = draft.find((s) => s.id === picked.slotId);
    if (!moving) return setPicked(null);
    if (moving.classId !== classId) {
      showToast('Casharka fasalkiisa gudihiisa ayaa la guurin karaa.');
      return;
    }
    if (occupant?.id === moving.id) return setPicked(null);
    const busy = teacherBusyAt(moving.teacherId, sh, day, period, moving.id);
    if (busy && busy.id !== occupant?.id) {
      showToast(`Isku-dhac: ${teacherById.get(moving.teacherId)?.fullName} wuxuu xilligan ku jiraa ${classLabel(classById.get(busy.classId))}.`);
      return;
    }
    if (occupant) {
      const busy2 = teacherBusyAt(occupant.teacherId, sh, moving.day, moving.period, occupant.id);
      if (busy2 && busy2.id !== moving.id) {
        showToast(`Is-dhaafsi lama samayn karo: ${teacherById.get(occupant.teacherId)?.fullName} waa mashquul.`);
        return;
      }
    }
    commit(
      draft.map((s) => {
        if (s.id === moving.id) return { ...s, day, period, timeRange: timesOf(sh)[period - 1] || '' };
        if (occupant && s.id === occupant.id)
          return { ...s, day: moving.day, period: moving.period, timeRange: timesOf(sh)[moving.period - 1] || '' };
        return s;
      })
    );
    setPicked(null);
  };

  const onCellClick = (classId: string, day: Day, period: number) => {
    if (!canEdit) return;
    if (picked) return placeAt(classId, day, period);
    const occ = slotAt.get(`${classId}|${day}|${period}`);
    setSelectedClassId(classId);
    if (occ) setPicked({ kind: 'slot', slotId: occ.id });
  };

  const removePicked = () => {
    if (picked?.kind !== 'slot') return;
    commit(draft.filter((s) => s.id !== picked.slotId));
    setPicked(null);
  };

  const runGenerate = (scope: 'shift' | 'all') => {
    const shifts: StudyShift[] = scope === 'all' ? ['Subax', 'Galab', 'Habeen'] : [shift];
    const label = scope === 'all' ? 'dhammaan xilliyada' : SHIFTS.find((s) => s.key === shift)?.label;
    if (!window.confirm(`Jadwal cusub ayaa la samaynayaa (${label}). Casharada hadda ku jira xilligaas waa la beddelayaa. Ma sii wadaa?`)) return;
    setGenerating(true);
    setTimeout(() => {
      const keep = draft.filter((s) => {
        const c = classById.get(s.classId);
        return c && !shifts.includes(shiftOfClass(c));
      });
      const res = generateTimetable(lessons, classes, config, shifts, keep);
      commit([...keep, ...res.slots]);
      setLastUnplaced(res.unplaced);
      setGenerating(false);
      setPicked(null);
      const miss = res.unplaced.reduce((n, u) => n + u.missing, 0);
      showToast(miss === 0 ? `Jadwalka waa la sameeyay: ${res.slots.length} cashar, isku-dhac la'aan.` : `${res.slots.length} cashar waa la dhigay; ${miss} ayaan meel loo helin (eeg Hubinta).`);
      if (miss > 0) setView('check');
    }, 30);
  };

  const applyImport = (res: TimetableImportResult) => {
    const replaced = new Set(res.classIds);
    setPending({ ...res, before: draft });
    commit([...draft.filter((s) => !replaced.has(s.classId)), ...res.slots]);
    setImportOpen(false);
    setPicked(null);
    setShift(shiftOfClass(classById.get(res.classIds[0])));
    setView('whole');
    showToast(`${res.slots.length} xiisadood ayaa qabyada galay (${replaced.size} fasal). Hubi, kaddibna riix Keydi.`);
  };

  const downloadExcel = (filled: boolean) =>
    downloadTimetableExcel(
      { classes: shiftClasses, shift, config, subjects, teachers, slots: filled ? draft : [] },
      `Jadwal-${filled ? shift : `qaab-${shift}`}.xlsx`
    );

  const saveConfig = () => {
    saveTimetableConfig(cfgDraft);
    // waqtiga cusub ha gaaro casharada hore u keydsan (bogga ardayga iyo macallinka ayaa ka akhriya)
    const next = timetable.map((s) => {
      const t = cfgDraft.shifts[shiftOfClass(classById.get(s.classId))]?.times[s.period - 1];
      return classById.has(s.classId) && t && t !== s.timeRange ? { ...s, timeRange: t } : s;
    });
    if (next.some((s, i) => s !== timetable[i])) replaceTimetable(next, 'Waqtiyada casharada waa la cusboonaysiiyay');
    if (pending) setPending({ ...pending, config: cfgDraft });
  };

  const clearShift = () => {
    if (!window.confirm(`Ka saar dhammaan casharada xilliga ${SHIFTS.find((s) => s.key === shift)?.label}?`)) return;
    commit(draft.filter((s) => shiftOfClass(classById.get(s.classId)) !== shift));
  };

  const saveDraft = () => {
    // Waqtiyada ku cusboonaysii dejinta hadda
    const next = draft
      .filter((s) => classById.has(s.classId))
      .map((s) => ({ ...s, timeRange: timesOf(shiftOfClass(classById.get(s.classId)))[s.period - 1] || s.timeRange }));
    if (pending) {
      saveSubjectsBulk(pending.subjects, 'UPDATE', `Jadwal la soo geliyey: ${pending.created} maado cusub`);
      if (JSON.stringify(pending.config) !== JSON.stringify(timetableConfig)) saveTimetableConfig(pending.config);
      setPending(null);
    }
    replaceTimetable(next, `Jadwalka waa la keydiyay (${next.length} cashar)`);
    setDirty(false);
    setHistory([]);
    showToast('Jadwalka waa la keydiyay.');
  };

  const discard = () => {
    setDraft(timetable);
    setPending(null);
    setDirty(false);
    setHistory([]);
    setPicked(null);
  };

  // ---- Print ----
  const printHtml = (title: string, body: string) => {
    const w = window.open('', '_blank');
    if (!w) return showToast('Daaqadda daabacaadda waa la xannibay (pop-up).');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Plus+Jakarta+Sans:wght@400;700&display=swap"><style>
      @page { size: A4 landscape; margin: 10mm; }
      body { font-family: 'Plus Jakarta Sans', Arial, sans-serif; color: #0f172a; }
      .ar { font-family: 'Amiri', 'Traditional Arabic', 'Sakkal Majalla', serif; }
      h1 { font-size: 16px; margin: 0 0 2px; } h2 { font-size: 13px; margin: 0 0 8px; color: #005A51; }
      table { border-collapse: collapse; table-layout: fixed; width: 100%; margin-bottom: 14px; page-break-inside: avoid; }
      th, td { border: 1px solid #94a3b8; padding: 4px; text-align: center; font-size: 11px; }
      th { background: #e2e8f0; } td.c { color: #fff; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .pg { page-break-after: always; } .muted { color: #64748b; font-weight: normal; font-size: 10px; }
    </style></head><body>${body}<script>window.onload=()=>{document.fonts.ready.then(()=>window.print());}</script></body></html>`);
    w.document.close();
  };
  const header = (sub: string) =>
    `<h1>${settings.institutionName || schoolBrand(settings).name}</h1><h2>Jadwalka Casharada · ${sub}</h2>`;

  const gridHtml = (sh: StudyShift, cellFor: (day: Day, p: number) => TimetableSlot[], showClass: boolean) => {
    const times = timesOf(sh);
    let h = `<table dir="rtl"><tr><th class="ar" style="font-size:18px">اليوم</th>${Array.from({ length: periodsOf(sh) }, (_, i) => `<th><span class="ar" style="font-size:17px">الحصة ${i + 1}</span><div class="muted" dir="ltr">${time12(times[i] || '')}</div></th>`).join('')}</tr>`;
    config.days.forEach((d) => {
      h += `<tr><th class="ar" style="font-size:18px">${DAY_AR[d] || d}</th>`;
      for (let p = 1; p <= periodsOf(sh); p++) {
        const arr = cellFor(d, p);
        if (arr.length === 0) h += '<td></td>';
        else {
          const s = arr[0];
          const sub = subjectById.get(s.subjectId);
          const extra = showClass ? classLabel(classById.get(s.classId)) : teacherById.get(s.teacherId)?.fullName || s.teacherName || '';
          h += `<td class="c" style="background:${colorFor(sub?.nameSomali || '?')}"><div class="ar" style="font-size:19px;line-height:1.4">${sub?.nameArabic || sub?.nameSomali || '?'}</div><div dir="auto" style="font-weight:normal;font-size:11px">${extra}</div></td>`;
        }
      }
      h += '</tr>';
    });
    return h + '</table>';
  };

  const printClasses = (ids: string[]) => {
    const body = ids
      .map((id, i) => {
        const c = classById.get(id);
        const sh = shiftOfClass(c);
        return `<div class="${i < ids.length - 1 ? 'pg' : ''}">${header(`${classLabel(c)} · ${sh}`)}${gridHtml(
          sh,
          (d, p) => draft.filter((s) => s.classId === id && s.day === d && s.period === p),
          false
        )}</div>`;
      })
      .join('');
    printHtml('Jadwalka Fasallada', body);
  };
  const printTeacher = (tid: string) => {
    const t = teacherById.get(tid);
    const mine = draft.filter((s) => s.teacherId === tid);
    const body = SHIFTS.filter((sh) => mine.some((s) => shiftOfClass(classById.get(s.classId)) === sh.key))
      .map((sh) =>
        `${header(`${t?.fullName || ''} · ${sh.label}`)}${gridHtml(
          sh.key,
          (d, p) => mine.filter((s) => s.day === d && s.period === p && shiftOfClass(classById.get(s.classId)) === sh.key),
          true
        )}`
      )
      .join('');
    printHtml(`Jadwalka ${t?.fullName || ''}`, body || header(t?.fullName || '') + '<p>Cashar looma qoondayn.</p>');
  };

  // ---- Checks ----
  const checks = useMemo(() => {
    const classIssues: string[] = [];
    classes.forEach((c) => {
      const sh = shiftOfClass(c);
      const need = lessons.filter((l) => l.classId === c.id).reduce((n, l) => n + l.count, 0);
      const cap = config.days.length * periodsOf(sh);
      if (need > cap) classIssues.push(`${classLabel(c)} (${sh}): ${need} cashar ayaa loo baahan yahay, laakiin jadwalku wuxuu qaadaa ${cap} oo kaliya.`);
    });
    const teacherIssues: string[] = [];
    const tl = new Map<string, number>();
    if (draft.length > 0) {
      // culayska dhabta ah: goobaha (maalin + cashar) ee macallinku jadwalka ku leeyahay (fasal isku-dhafan = hal goob)
      const seen = new Set<string>();
      draft.forEach((s) => {
        if (!s.teacherId) return;
        const sh = shiftOfClass(classById.get(s.classId));
        const k = `${s.teacherId}|${sh}|${s.day}|${s.period}`;
        if (seen.has(k)) return;
        seen.add(k);
        tl.set(`${s.teacherId}|${sh}`, (tl.get(`${s.teacherId}|${sh}`) || 0) + 1);
      });
    } else {
      lessons.forEach((l) => l.teacherId && tl.set(`${l.teacherId}|${l.shift}`, (tl.get(`${l.teacherId}|${l.shift}`) || 0) + l.count));
    }
    tl.forEach((n, k) => {
      const [tid, sh] = k.split('|') as [string, StudyShift];
      const cap = config.days.length * periodsOf(sh);
      if (n > cap) teacherIssues.push(`${teacherById.get(tid)?.fullName || tid} (${sh}): ${n} cashar > ${cap} goobood.`);
    });
    const noTeacher = lessons.filter((l) => !l.teacherId).length;
    const unplaced = lessons.filter((l) => remainingFor(l) > 0);
    const orphans = draft.filter((s) => !subjectById.has(s.subjectId) || !classById.has(s.classId)).length;
    const outside = draft.filter((s) => {
      const c = classById.get(s.classId);
      return c && (s.period > periodsOf(shiftOfClass(c)) || !config.days.includes(s.day));
    }).length;
    return { classIssues, teacherIssues, noTeacher, unplaced, orphans, outside };
  }, [classes, lessons, config, draft, subjectById, classById, teacherById]); // eslint-disable-line react-hooks/exhaustive-deps

  const totalNeeded = lessons.filter((l) => l.shift === shift).reduce((n, l) => n + l.count, 0);
  const totalPlaced = draft.filter((s) => shiftOfClass(classById.get(s.classId)) === shift).length;

  // ---- Cells ----
  const renderCell = (classId: string, day: Day, period: number, big = false, key?: string | number) => {
    const s = slotAt.get(`${classId}|${day}|${period}`);
    const sub = s ? subjectById.get(s.subjectId) : undefined;
    const isPicked = picked?.kind === 'slot' && s && picked.slotId === s.id;
    const bad = s && conflicts.bad.has(s.id);
    const bg = s ? colorFor(sub?.nameSomali || '?') : undefined;
    const canDrop = !!picked && canEdit;
    return (
      <td
        key={key}
        onClick={() => onCellClick(classId, day, period)}
        onDragOver={(e) => canDrop && e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          placeAt(classId, day, period);
        }}
        title={s ? `${sub?.nameSomali || '?'} — ${teacherById.get(s.teacherId)?.fullName || s.teacherName || 'Macallin la’aan'}\n${day} · cashar ${period}` : `${day} · cashar ${period}`}
        className={`p-0 border border-slate-300 dark:border-slate-700 ${canEdit ? 'cursor-pointer' : ''} ${
          !s && canDrop ? 'hover:bg-teal-100 dark:hover:bg-teal-900/40' : ''
        }`}
      >
        {s ? (
          <div
            draggable={canEdit}
            onDragStart={() => setPicked({ kind: 'slot', slotId: s.id })}
            style={{ background: bg, color: LIGHT.has(bg || '') ? '#1f2937' : '#fff' }}
            className={`flex flex-col items-center justify-center text-center leading-tight ${big ? 'min-h-[64px] px-1.5 py-1.5' : 'h-9 px-0.5'} ${
              isPicked ? 'ring-4 ring-inset ring-yellow-300' : ''
            } ${bad ? 'outline outline-2 -outline-offset-2 outline-red-600' : ''}`}
          >
            <span className={`font-bold ${big ? 'text-[12px]' : 'text-[10px]'} truncate max-w-full`}>{big ? sub?.nameSomali || '?' : shortName(sub)}</span>
            {big && <span className="text-[10px] opacity-90 truncate max-w-full">{teacherById.get(s.teacherId)?.fullName || s.teacherName || '—'}</span>}
          </div>
        ) : (
          <div className={big ? 'min-h-[64px]' : 'h-9'} />
        )}
      </td>
    );
  };

  // ---- Lesson tray (sida aSc hoosta) ----
  const trayLessons = lessons.filter((l) => l.classId === selectedClassId);
  const renderTray = () => (
    <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
          Casharada {classLabel(classById.get(selectedClassId))} · riix kaarka, kadibna riix goob bannaan
        </span>
        {picked && (
          <span className="flex items-center gap-2 text-[11px]">
            <span className="px-2 py-0.5 rounded bg-yellow-100 text-yellow-800 font-semibold">La doortay</span>
            {picked.kind === 'slot' && canEdit && (
              <button onClick={removePicked} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 text-white font-semibold">
                <Trash2 className="w-3 h-3" /> Ka saar
              </button>
            )}
            <button onClick={() => setPicked(null)} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-200 text-slate-700">
              <X className="w-3 h-3" /> Jooji (Esc)
            </button>
          </span>
        )}
      </div>
      {trayLessons.length === 0 ? (
        <p className="text-[11px] text-slate-500">Fasalkan maado looma qoondayn. Tag Fasallada → Maadooyinka.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {trayLessons.map((l) => {
            const sub = subjectById.get(l.subjectId);
            const left = remainingFor(l);
            const bg = colorFor(sub?.nameSomali || '?');
            const on = picked?.kind === 'lesson' && picked.subjectId === l.subjectId;
            return (
              <button
                key={l.subjectId}
                type="button"
                disabled={!canEdit || left <= 0}
                draggable={canEdit && left > 0}
                onDragStart={() => setPicked({ kind: 'lesson', subjectId: l.subjectId })}
                onClick={() => setPicked(on ? null : { kind: 'lesson', subjectId: l.subjectId })}
                style={{ background: left > 0 ? bg : undefined, color: left > 0 ? (LIGHT.has(bg) ? '#1f2937' : '#fff') : undefined }}
                className={`text-left px-3 py-1.5 rounded-lg text-[11px] shadow-xs disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-700 ${
                  on ? 'ring-4 ring-yellow-300' : ''
                }`}
              >
                <div className="font-bold">{sub?.nameSomali}</div>
                <div className="opacity-90">
                  {teacherById.get(l.teacherId)?.fullName || 'Macallin la’aan'} · {left > 0 ? `${left}/${l.count} haray` : 'dhammaaday'}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderShiftPicker = () => (
    <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs font-semibold">
      {SHIFTS.map((sh) => {
        const Icon = sh.icon;
        const n = classes.filter((c) => shiftOfClass(c) === sh.key).length;
        if (n === 0) return null;
        return (
          <button
            key={sh.key}
            onClick={() => {
              setShift(sh.key);
              setPicked(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md ${shift === sh.key ? 'bg-white dark:bg-slate-900 shadow-xs text-[#005A51] dark:text-teal-400' : 'text-slate-500'}`}
          >
            <Icon className="w-3.5 h-3.5" /> {sh.label}
          </button>
        );
      })}
    </div>
  );

  const periodsHere = periodsOf(shift);
  const timesHere = timesOf(shift);

  const tabs: { key: View; label: string; icon: React.ElementType; show: boolean }[] = [
    { key: 'whole', label: 'Guud (Whole)', icon: LayoutGrid, show: !isTeacherUser },
    { key: 'class', label: 'Fasal', icon: School, show: !isTeacherUser },
    { key: 'teacher', label: 'Macallin', icon: User, show: true },
    { key: 'check', label: 'Hubinta', icon: ListChecks, show: canEdit },
    { key: 'settings', label: 'Dejinta', icon: Settings2, show: canEdit },
  ];

  const issuesCount =
    conflicts.list.length + checks.classIssues.length + checks.teacherIssues.length + (checks.unplaced.length > 0 ? 1 : 0);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Jadwalka Casharada (Timetable)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sida aSc Timetables: maadooyinka fasallada ayaa casharo noqda, kadibna si toos ah ayaa loo qorsheeyaa ama gacanta lagu dhigaa.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <>
                <button
                  onClick={() => setImportOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#00897B] hover:bg-[#00766a] rounded-lg"
                >
                  <Upload className="w-3.5 h-3.5" /> Soo geli jadwal (PDF, Excel, Word)
                </button>
                {importOpen && (
                  <TimetableImport config={config} slots={draft} subjects={subjects} onApply={applyImport} onClose={() => setImportOpen(false)} />
                )}
                <button
                  onClick={() => runGenerate('shift')}
                  disabled={generating}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#005A51] hover:bg-[#004841] rounded-lg disabled:opacity-60"
                >
                  <Wand2 className="w-3.5 h-3.5" /> {generating ? 'Waa la samaynayaa…' : 'Samee jadwal (xilligan)'}
                </button>
                <button
                  onClick={() => runGenerate('all')}
                  disabled={generating}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#005A51] bg-teal-50 hover:bg-teal-100 rounded-lg disabled:opacity-60"
                >
                  <Wand2 className="w-3.5 h-3.5" /> Dhammaan xilliyada
                </button>
                <button
                  onClick={undo}
                  disabled={history.length === 0}
                  title="Dib u celi"
                  className="p-2 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-40"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={saveDraft}
                  disabled={!dirty}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-900 bg-[#FCA700] hover:bg-[#E69500] rounded-lg disabled:opacity-40"
                >
                  <Save className="w-3.5 h-3.5" /> Keydi
                </button>
              </>
            )}
          </div>
        </div>
        {dirty && canEdit && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
            <span>Isbeddello aan la keydin ayaa jira. Riix <strong>Keydi</strong> si ay u noqdaan jadwalka rasmiga ah.</span>
            <button onClick={discard} className="font-semibold underline">
              Iska tuur
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {tabs
            .filter((t) => t.show)
            .map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.key}
                  onClick={() => setView(t.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    view === t.key
                      ? 'bg-[#005A51] text-white border-[#005A51]'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {t.label}
                  {t.key === 'check' && issuesCount > 0 && (
                    <span className="ml-1 px-1.5 rounded-full bg-red-600 text-white text-[10px]">{issuesCount}</span>
                  )}
                </button>
              );
            })}
        </div>
      </div>

      {/* WHOLE */}
      {view === 'whole' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {renderShiftPicker()}
            <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
              <span>
                Casharada la dhigay: <strong>{totalPlaced}</strong> / {totalNeeded}
              </span>
              {conflicts.list.length > 0 ? (
                <span className="inline-flex items-center gap-1 text-red-600 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" /> {conflicts.list.length} isku-dhac
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Isku-dhac ma jiro
                </span>
              )}
              <button onClick={() => printClasses(shiftClasses.map((c) => c.id))} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800">
                <Printer className="w-3.5 h-3.5" /> Daabac fasallada
              </button>
              <button
                onClick={() => printClasses(classes.filter((c) => draft.some((s) => s.classId === c.id)).map((c) => c.id))}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800"
              >
                <Printer className="w-3.5 h-3.5" /> Daabac dhammaan
              </button>
              {canEdit && (
                <>
                  <button onClick={() => downloadExcel(false)} title="Qaab madhan oo aad buuxiso, kaddibna soo geliso" className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800">
                    <Download className="w-3.5 h-3.5" /> Qaab madhan (Excel)
                  </button>
                  <button onClick={() => downloadExcel(true)} title="Jadwalka hadda ku jira, wax ka beddel oo dib u soo geli" className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800">
                    <Download className="w-3.5 h-3.5" /> Jadwalka (Excel)
                  </button>
                </>
              )}
              {canEdit && (
                <button onClick={clearShift} className="inline-flex items-center gap-1 px-2 py-1 rounded text-red-600 bg-red-50">
                  <Trash2 className="w-3.5 h-3.5" /> Nadiifi xilliga
                </button>
              )}
            </div>
          </div>

          {shiftClasses.length === 0 ? (
            <p className="text-xs text-slate-500">Xilligan fasal kuma jiro.</p>
          ) : periodsHere === 0 || config.days.length === 0 ? (
            <p className="text-xs text-slate-500">Dejinta jadwalka (maalmo / casharo) weli lama samayn. Tag Dejinta.</p>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-auto shadow-2xs">
              <table className="border-collapse text-xs min-w-max">
                <thead>
                  <tr>
                    <th rowSpan={2} className="sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-3 py-1 text-left min-w-[150px]">
                      Fasalka
                    </th>
                    {config.days.map((d) => (
                      <th key={d} colSpan={periodsHere} className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 border-l-2 border-l-slate-500 py-1 text-[11px]">
                        {d}
                      </th>
                    ))}
                  </tr>
                  <tr>
                    {config.days.map((d) =>
                      Array.from({ length: periodsHere }, (_, i) => (
                        <th
                          key={`${d}-${i}`}
                          title={timesHere[i]}
                          className={`bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 w-11 text-[10px] font-semibold ${i === 0 ? 'border-l-2 border-l-slate-500' : ''}`}
                        >
                          {i + 1}
                        </th>
                      ))
                    )}
                  </tr>
                </thead>
                <tbody>
                  {shiftClasses.map((c) => (
                    <tr key={c.id} className={selectedClassId === c.id ? 'bg-yellow-50 dark:bg-yellow-900/10' : ''}>
                      <th
                        onClick={() => setSelectedClassId(c.id)}
                        className={`sticky left-0 z-10 border border-slate-300 dark:border-slate-700 px-3 text-left font-semibold cursor-pointer whitespace-nowrap ${
                          selectedClassId === c.id ? 'bg-yellow-100 dark:bg-yellow-900/40' : 'bg-white dark:bg-slate-900'
                        }`}
                      >
                        {classLabel(c)}
                        {lessons.some((l) => l.classId === c.id && remainingFor(l) > 0) && (
                          <span className="ml-1 text-[9px] text-red-600" title="Casharo aan la dhigin ayaa jira">●</span>
                        )}
                      </th>
                      {config.days.map((d) =>
                        Array.from({ length: periodsHere }, (_, i) => renderCell(c.id, d, i + 1, false, `${d}-${i}`))
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {canEdit && selectedClassId && renderTray()}
        </div>
      )}

      {/* CLASS */}
      {view === 'class' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {renderShiftPicker()}
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 dark:bg-slate-900 rounded-lg"
            >
              {shiftClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {classLabel(c)}
                </option>
              ))}
            </select>
            <button onClick={() => printClasses([selectedClassId])} className="inline-flex items-center gap-1 px-3 py-2 text-xs rounded-lg bg-slate-100 dark:bg-slate-800">
              <Printer className="w-3.5 h-3.5" /> Daabac
            </button>
          </div>
          {selectedClassId && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-auto shadow-2xs">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr>
                    <th className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-3 py-2 w-24">Maalin</th>
                    {Array.from({ length: periodsHere }, (_, i) => (
                      <th key={i} className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 py-1.5">
                        {i + 1}
                        <div className="text-[10px] font-normal text-slate-500">{timesHere[i]}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {config.days.map((d) => (
                    <tr key={d}>
                      <th className="bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 px-3">{d}</th>
                      {Array.from({ length: periodsHere }, (_, i) => renderCell(selectedClassId, d, i + 1, true, i))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {canEdit && selectedClassId && renderTray()}
        </div>
      )}

      {/* TEACHER */}
      {view === 'teacher' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedTeacherId}
              disabled={isTeacherUser}
              onChange={(e) => setSelectedTeacherId(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 dark:bg-slate-900 rounded-lg"
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>
            <button onClick={() => printTeacher(selectedTeacherId)} className="inline-flex items-center gap-1 px-3 py-2 text-xs rounded-lg bg-slate-100 dark:bg-slate-800">
              <Printer className="w-3.5 h-3.5" /> Daabac
            </button>
            <span className="text-[11px] text-slate-500">
              {draft.filter((s) => s.teacherId === selectedTeacherId).length} cashar toddobaadkii
            </span>
          </div>
          {SHIFTS.map((sh) => {
            const mine = draft.filter((s) => s.teacherId === selectedTeacherId && shiftOfClass(classById.get(s.classId)) === sh.key);
            if (mine.length === 0) return null;
            const Icon = sh.icon;
            return (
              <div key={sh.key} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-auto shadow-2xs">
                <div className="px-4 py-2 text-xs font-bold flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800">
                  <Icon className="w-3.5 h-3.5 text-amber-600" /> {sh.label}
                </div>
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-3 py-2 w-24">Maalin</th>
                      {Array.from({ length: periodsOf(sh.key) }, (_, i) => (
                        <th key={i} className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 py-1.5">
                          {i + 1}
                          <div className="text-[10px] font-normal text-slate-500">{timesOf(sh.key)[i]}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {config.days.map((d) => (
                      <tr key={d}>
                        <th className="bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 px-3">{d}</th>
                        {Array.from({ length: periodsOf(sh.key) }, (_, i) => {
                          const arr = mine.filter((s) => s.day === d && s.period === i + 1);
                          const s = arr[0];
                          const sub = s ? subjectById.get(s.subjectId) : undefined;
                          const bg = s ? colorFor(sub?.nameSomali || '?') : undefined;
                          return (
                            <td key={i} className="p-0 border border-slate-300 dark:border-slate-700">
                              {s ? (
                                <div
                                  style={{ background: bg, color: LIGHT.has(bg || '') ? '#1f2937' : '#fff' }}
                                  className={`min-h-[60px] flex flex-col items-center justify-center text-center px-1 ${arr.length > 1 ? 'outline outline-2 -outline-offset-2 outline-red-600' : ''}`}
                                >
                                  <span className="font-bold text-[12px]">{sub?.nameSomali}</span>
                                  <span className="text-[10px] opacity-90">{classLabel(classById.get(s.classId))}</span>
                                  {arr.length > 1 && <span className="text-[9px] font-bold">+{arr.length - 1} isku-dhac</span>}
                                </div>
                              ) : (
                                <div className="min-h-[60px]" />
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
          {draft.filter((s) => s.teacherId === selectedTeacherId).length === 0 && (
            <p className="text-xs text-slate-500">Macallinkan weli cashar looma qorsheyn.</p>
          )}
        </div>
      )}

      {/* CHECK (sida aSc Verification) */}
      {view === 'check' && canEdit && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <h3 className="text-sm font-bold">Casharada aan la dhigin</h3>
            {checks.unplaced.length === 0 ? (
              <p className="text-xs text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> Dhammaan casharada waa la dhigay.
              </p>
            ) : (
              <ul className="text-xs space-y-1 max-h-80 overflow-y-auto">
                {checks.unplaced.map((l) => (
                  <li key={l.subjectId} className="flex justify-between gap-2 border-b border-slate-100 dark:border-slate-800 py-1">
                    <span>
                      <strong>{classLabel(classById.get(l.classId))}</strong> · {subjectById.get(l.subjectId)?.nameSomali} —{' '}
                      {teacherById.get(l.teacherId)?.fullName || 'macallin la’aan'}
                    </span>
                    <span className="text-red-600 font-semibold whitespace-nowrap">{remainingFor(l)} haray</span>
                  </li>
                ))}
              </ul>
            )}
            {lastUnplaced && lastUnplaced.length > 0 && (
              <p className="text-[11px] text-slate-500">
                Talo: kordhi tirada casharada maalinta (Dejinta), yaree casharada maadada, ama macallinka culayska badan qaar ka mid ah u wareeji macallin kale.
              </p>
            )}
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <h3 className="text-sm font-bold">Hubinta (Verification)</h3>
            {[
              { title: 'Isku-dhac (macallin / fasal)', items: conflicts.list },
              { title: 'Fasallo casharo ka badan inta jadwalku qaado', items: checks.classIssues },
              { title: 'Macallimiin culays ka badan', items: checks.teacherIssues },
            ].map((g) => (
              <div key={g.title}>
                <p className="text-xs font-semibold flex items-center gap-1">
                  {g.items.length === 0 ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <AlertTriangle className="w-3.5 h-3.5 text-red-600" />}
                  {g.title} ({g.items.length})
                </p>
                {g.items.length > 0 && (
                  <ul className="mt-1 ml-5 list-disc text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                    {g.items.slice(0, 30).map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            <ul className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
              <li>Casharo aan macallin lahayn: {checks.noTeacher}</li>
              <li>Casharo maadadoodii ama fasalkoodii la tirtiray: {checks.orphans}</li>
              <li>Casharo ka baxsan maalmaha / casharada dejinta: {checks.outside}</li>
            </ul>
          </div>
        </div>
      )}

      {/* SETTINGS */}
      {view === 'settings' && canEdit && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 text-xs">
          <div>
            <p className="font-bold text-sm mb-2">Maalmaha dugsiga</p>
            <div className="flex flex-wrap gap-2">
              {ALL_DAYS.map((d) => {
                const on = cfgDraft.days.includes(d);
                return (
                  <label key={d} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border cursor-pointer ${on ? 'bg-teal-50 border-teal-300' : 'border-slate-200'}`}>
                    <input
                      type="checkbox"
                      checked={on}
                      className="accent-[#005A51]"
                      onChange={(e) =>
                        setCfgDraft({
                          ...cfgDraft,
                          days: ALL_DAYS.filter((x) => (x === d ? e.target.checked : cfgDraft.days.includes(x))),
                        })
                      }
                    />
                    {d}
                  </label>
                );
              })}
            </div>
          </div>
          <div className="grid md:grid-cols-3 gap-4">
            {SHIFTS.map((sh) => {
              const sc = cfgDraft.shifts[sh.key];
              const Icon = sh.icon;
              return (
                <div key={sh.key} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                  <p className="font-bold flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5 text-amber-600" /> {sh.label}
                  </p>
                  <label className="flex items-center justify-between gap-2">
                    Casharo maalintii
                    <input
                      type="number"
                      min={0}
                      max={12}
                      value={sc.periods}
                      onChange={(e) => {
                        const n = Math.max(0, Math.min(12, Number(e.target.value) || 0));
                        const times = Array.from({ length: n }, (_, i) => sc.times[i] || '');
                        setCfgDraft({ ...cfgDraft, shifts: { ...cfgDraft.shifts, [sh.key]: { periods: n, times } } });
                      }}
                      className="w-16 px-2 py-1 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded text-center"
                    />
                  </label>
                  {(() => {
                    const q = quick[sh.key] || { start: (sc.times[0] || '').split('-')[0].trim(), minutes: '40' };
                    const times = buildTimes(q.start, Number(q.minutes), sc.periods);
                    const set = (v: Partial<typeof q>) => setQuick({ ...quick, [sh.key]: { ...q, ...v } });
                    return (
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 space-y-2">
                        <div className="flex items-center gap-2">
                          <label className="flex-1">
                            <span className="block text-slate-500 mb-0.5">Bilowga</span>
                            <input
                              type="time"
                              value={q.start}
                              onChange={(e) => set({ start: e.target.value })}
                              className="w-full px-2 py-1 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded"
                            />
                          </label>
                          <label className="w-24">
                            <span className="block text-slate-500 mb-0.5">Daqiiqo/xiisad</span>
                            <input
                              type="number"
                              min={10}
                              max={180}
                              value={q.minutes}
                              onChange={(e) => set({ minutes: e.target.value })}
                              className="w-full px-2 py-1 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded text-center"
                            />
                          </label>
                        </div>
                        <button
                          type="button"
                          disabled={!times}
                          onClick={() => times && setCfgDraft({ ...cfgDraft, shifts: { ...cfgDraft.shifts, [sh.key]: { ...sc, times } } })}
                          className="w-full px-2 py-1.5 rounded font-semibold text-[#005A51] dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 disabled:opacity-40"
                        >
                          Xisaabi waqtiyada
                        </button>
                      </div>
                    );
                  })()}
                  {Array.from({ length: sc.periods }, (_, i) => (
                    <label key={i} className="flex items-center gap-2">
                      <span className="w-14 text-slate-500">Cashar {i + 1}</span>
                      <input
                        value={sc.times[i] || ''}
                        placeholder="07:30 - 08:15"
                        onChange={(e) => {
                          const times = [...sc.times];
                          times[i] = e.target.value;
                          setCfgDraft({ ...cfgDraft, shifts: { ...cfgDraft.shifts, [sh.key]: { ...sc, times } } });
                        }}
                        className="flex-1 px-2 py-1 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded font-mono-numbers"
                      />
                    </label>
                  ))}
                </div>
              );
            })}
          </div>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              className="accent-[#005A51]"
              checked={cfgDraft.avoidSameSubjectTwicePerDay}
              onChange={(e) => setCfgDraft({ ...cfgDraft, avoidSameSubjectTwicePerDay: e.target.checked })}
            />
            Isla maadada hal maalin laba jeer ha lagu dhigin (haddii ay suurtagal tahay)
          </label>
          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
            <p className="text-[11px] text-slate-500 flex items-center gap-1">
              <Lock className="w-3 h-3" /> Macallinku Subax iyo Galab wuu dhigi karaa; isku xilli laba fasal kuma dhigi karo.
            </p>
            <button
              onClick={saveConfig}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-bold text-white bg-[#005A51] hover:bg-[#004841] rounded-lg"
            >
              <Save className="w-3.5 h-3.5" /> Keydi dejinta
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
