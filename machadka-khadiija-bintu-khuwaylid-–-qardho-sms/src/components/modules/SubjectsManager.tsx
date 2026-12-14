import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { SchoolClass, StudyShift, Subject } from '../../types';
import { PlusCircle, Edit, Trash2, X, Search, Sun, Sunset, Moon, AlertTriangle, BookOpen, CheckSquare } from 'lucide-react';

const SHIFTS: { key: StudyShift; label: string; icon: React.ElementType; tone: string }[] = [
  { key: 'Subax', label: 'Subax', icon: Sun, tone: 'text-amber-600' },
  { key: 'Galab', label: 'Galab', icon: Sunset, tone: 'text-orange-600' },
  { key: 'Habeen', label: 'Habeenlay', icon: Moon, tone: 'text-indigo-600' },
];

const norm = (v: string | undefined) => (v || '').replace(/\s+/g, ' ').trim().toLowerCase();
const shiftOf = (c?: SchoolClass): StudyShift => (c?.shift || 'Subax') as StudyShift;
const classLabel = (c?: SchoolClass) => (c ? `${c.name}${c.section ? ` (${c.section})` : ''}` : 'Fasal la tirtiray');

interface SubjectGroup {
  key: string;
  rep: Subject;
  rows: Subject[];
}

interface ClassPick {
  checked: boolean;
  teacherId: string;
  periods: number;
}

interface FormState {
  nameSomali: string;
  nameArabic: string;
  code: string;
  teacherId: string;
  creditHours: number;
  maxMarks: number;
  passMarks: number;
  picks: Record<string, ClassPick>;
}

/**
 * Maadooyinka: hal mar ayaa maadada la abuuraa (Fiqi, Xadiis, Qur'aan…), kadibna
 * fasallada lagu calaamadeeyaa (tick). Fasal kasta wuxuu yeelan karaa macallin
 * iyo tirada casharada toddobaadkii u gaar ah. Gudaha, fasal kasta waa hal
 * diiwaan oo Subject ah, sidaas darteed imtixaanada iyo jadwalku sidoodii ayay u shaqeeyaan.
 */
export const SubjectsManager: React.FC = () => {
  const { subjects, allClasses: classes, teachers, marks, timetable, replaceTimetable, saveSubjectsBulk, currentRole, showToast } = useApp();
  const canManage = currentRole === 'Super Admin' || currentRole === 'Administrator' || currentRole === 'Academic Manager';

  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);

  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const teacherName = (id: string) => teachers.find((t) => t.id === id)?.fullName || '—';
  const subjectIdsWithMarks = useMemo(() => new Set(marks.map((m) => m.subjectId)), [marks]);

  const groups: SubjectGroup[] = useMemo(() => {
    const map = new Map<string, SubjectGroup>();
    subjects.forEach((s) => {
      const key = norm(s.nameSomali) || norm(s.nameArabic) || s.id;
      const g = map.get(key);
      if (g) g.rows.push(s);
      else map.set(key, { key, rep: s, rows: [s] });
    });
    return [...map.values()].sort((a, b) => a.rep.nameSomali.localeCompare(b.rep.nameSomali));
  }, [subjects]);

  const visibleGroups = groups.filter((g) => {
    const q = norm(query);
    if (!q) return true;
    return (
      norm(g.rep.nameSomali).includes(q) ||
      norm(g.rep.nameArabic).includes(q) ||
      norm(g.rep.code).includes(q) ||
      g.rows.some((r) => norm(teacherName(r.teacherId)).includes(q) || norm(classById.get(r.classId)?.name).includes(q))
    );
  });

  const sortedClasses = useMemo(
    () =>
      [...classes].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
    [classes]
  );

  const openCreate = () => {
    setEditingKey(null);
    setForm({
      nameSomali: '',
      nameArabic: '',
      code: '',
      teacherId: '',
      creditHours: 2,
      maxMarks: 100,
      passMarks: 50,
      picks: {},
    });
    setModalOpen(true);
  };

  const openEdit = (g: SubjectGroup) => {
    const picks: Record<string, ClassPick> = {};
    g.rows.forEach((r) => {
      if (r.classId && classById.has(r.classId) && !picks[r.classId]) {
        picks[r.classId] = { checked: true, teacherId: r.teacherId || '', periods: r.creditHours || 1 };
      }
    });
    setEditingKey(g.key);
    setForm({
      nameSomali: g.rep.nameSomali,
      nameArabic: g.rep.nameArabic,
      code: g.rep.code,
      teacherId: g.rep.teacherId || '',
      creditHours: g.rep.creditHours || 2,
      maxMarks: g.rep.maxMarks || 100,
      passMarks: g.rep.passMarks || 50,
      picks,
    });
    setModalOpen(true);
  };

  const setPick = (classId: string, patch: Partial<ClassPick>) => {
    setForm((f) => {
      if (!f) return f;
      const cur = f.picks[classId] || { checked: false, teacherId: f.teacherId, periods: f.creditHours };
      return { ...f, picks: { ...f.picks, [classId]: { ...cur, ...patch } } };
    });
  };

  const toggleShift = (shift: StudyShift, on: boolean) => {
    setForm((f) => {
      if (!f) return f;
      const picks = { ...f.picks };
      classes
        .filter((c) => shiftOf(c) === shift)
        .forEach((c) => {
          const cur = picks[c.id] || { checked: false, teacherId: f.teacherId, periods: f.creditHours };
          picks[c.id] = { ...cur, checked: on };
        });
      return { ...f, picks };
    });
  };

  // Macallinka guud ama saacadaha guud: ku dhex rid fasallada la doortay ee aan si gaar ah loo beddelin
  const applyDefaultsToChecked = () => {
    setForm((f) => {
      if (!f) return f;
      const picks = { ...f.picks };
      Object.keys(picks).forEach((id) => {
        if (picks[id].checked) picks[id] = { ...picks[id], teacherId: f.teacherId, periods: f.creditHours };
      });
      return { ...f, picks };
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !canManage) return;
    const name = form.nameSomali.trim();
    if (!name) return;
    const newKey = norm(name);
    if (newKey !== editingKey && groups.some((g) => g.key === newKey)) {
      showToast(`Maadada "${name}" horey ayay u jirtaa. Riix "Wax ka beddel" si aad fasallo ugu darto.`);
      return;
    }

    const base = {
      code: form.code.trim() || name.slice(0, 3).toUpperCase(),
      nameSomali: name,
      nameArabic: form.nameArabic.trim(),
      maxMarks: Number(form.maxMarks) || 100,
      passMarks: Number(form.passMarks) || 50,
    };
    const checkedIds = Object.keys(form.picks).filter((id) => form.picks[id].checked && classById.has(id));
    const existingRows = editingKey ? groups.find((g) => g.key === editingKey)?.rows || [] : [];
    const otherSubjects = subjects.filter((s) => !existingRows.some((r) => r.id === s.id));

    const kept: Subject[] = [];
    const removedIds: string[] = [];
    const blocked: string[] = [];
    const stamp = Date.now().toString(36).toUpperCase();
    let n = 0;

    // Fasal kasta oo la doortay: cusboonaysii diiwaanka jira ama abuur mid cusub
    checkedIds.forEach((classId) => {
      const pick = form.picks[classId];
      const existing = existingRows.find((r) => r.classId === classId && !kept.some((k) => k.id === r.id));
      const row: Subject = {
        ...(existing || { id: `SUB-${stamp}-${++n}` }),
        ...base,
        classId,
        teacherId: pick.teacherId || form.teacherId || '',
        creditHours: Math.max(0, Number(pick.periods) || 0),
      } as Subject;
      kept.push(row);
    });

    // Diiwaannada aan hadda la dooran (ama nuqullada isku fasalka ah): tirtir haddii aan dhibco lahayn
    existingRows
      .filter((r) => !kept.some((k) => k.id === r.id))
      .forEach((r) => {
        const isEmptyCatalogRow = !r.classId;
        if (subjectIdsWithMarks.has(r.id)) {
          blocked.push(classLabel(classById.get(r.classId)));
          kept.push({ ...r, ...base });
        } else if (isEmptyCatalogRow && checkedIds.length === 0) {
          kept.push({ ...r, ...base, teacherId: form.teacherId, creditHours: Number(form.creditHours) || 0 });
        } else {
          removedIds.push(r.id);
        }
      });

    // Maado aan fasal lahayn: hal diiwaan oo kaliya (liiska guud)
    if (kept.length === 0) {
      kept.push({
        id: `SUB-${stamp}-0`,
        ...base,
        classId: '',
        teacherId: form.teacherId || '',
        creditHours: Number(form.creditHours) || 0,
      } as Subject);
    }

    saveSubjectsBulk(
      [...otherSubjects, ...kept],
      editingKey ? 'UPDATE' : 'CREATE',
      `${editingKey ? 'Maadada waa la beddelay' : 'Maado cusub'}: ${name} → ${checkedIds.length} fasal`
    );

    if (removedIds.length > 0 && timetable.some((t) => removedIds.includes(t.subjectId))) {
      replaceTimetable(
        timetable.filter((t) => !removedIds.includes(t.subjectId)),
        `Jadwalka: casharada maadada ${name} ee fasallada laga saaray waa la tirtiray`
      );
    }

    setModalOpen(false);
    showToast(
      blocked.length > 0
        ? `Waa la keydiyay. Fasallada (${blocked.join(', ')}) lama saarin maxaa yeelay dhibco ayaa ku jira.`
        : `Maadada "${name}" waxaa loo qoondeeyay ${checkedIds.length} fasal.`
    );
  };

  const handleDeleteGroup = (g: SubjectGroup) => {
    const withMarks = g.rows.filter((r) => subjectIdsWithMarks.has(r.id));
    const removable = g.rows.filter((r) => !subjectIdsWithMarks.has(r.id)).map((r) => r.id);
    saveSubjectsBulk(
      subjects.filter((s) => !removable.includes(s.id)),
      'DELETE',
      `Maadada waa la tirtiray: ${g.rep.nameSomali} (${removable.length} fasal)`
    );
    if (timetable.some((t) => removable.includes(t.subjectId))) {
      replaceTimetable(timetable.filter((t) => !removable.includes(t.subjectId)), `Jadwalka: casharada ${g.rep.nameSomali} waa la tirtiray`);
    }
    setConfirmDeleteKey(null);
    showToast(
      withMarks.length > 0
        ? `${removable.length} waa la tirtiray; ${withMarks.length} fasal waa la reebay maxaa yeelay dhibco ayaa ku jira.`
        : `Maadada "${g.rep.nameSomali}" waa la tirtiray.`
    );
  };

  const checkedCount = form ? Object.values(form.picks).filter((p) => p.checked).length : 0;
  const totalPeriods = form
    ? Object.entries(form.picks).reduce((sum, [id, p]) => (p.checked && classById.has(id) ? sum + (Number(p.periods) || 0) : sum), 0)
    : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-slate-500 dark:text-slate-400">
          Hal mar abuur maadada, kadibna u calaamadee fasallada ay ka dhigato iyo macallinka fasal kasta.
          <span className="ml-1 font-semibold text-slate-700 dark:text-slate-200">{groups.length} maado · {subjects.filter((s) => s.classId).length} qoondayn</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Raadi maado, macallin, fasal…"
              className="pl-8 pr-3 py-2 text-xs border border-slate-200 dark:border-slate-700 dark:bg-slate-900 rounded-lg w-56"
            />
          </div>
          {canManage && (
            <button
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#005A51] hover:bg-[#004841] rounded-lg shadow-xs whitespace-nowrap"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Ku Dar Maado Cusub
            </button>
          )}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-2xs">
        <table className="w-full text-left text-xs border-collapse min-w-[860px]">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
              <th className="px-4 py-3 w-24">Koodhka</th>
              <th className="px-4 py-3 w-48">Maadada</th>
              <th className="px-3 py-3">Fasallada &amp; Macallimiinta</th>
              <th className="px-3 py-3 text-center w-28">Casharo / toddobaad</th>
              <th className="px-3 py-3 text-center w-24">Max / Pass</th>
              {canManage && <th className="px-4 py-3 text-right w-32">Ficil</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleGroups.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                  Maado lama helin.
                </td>
              </tr>
            )}
            {visibleGroups.map((g) => {
              const assigned = g.rows.filter((r) => r.classId);
              const perClass = new Map<string, number>();
              assigned.forEach((r) => perClass.set(r.classId, (perClass.get(r.classId) || 0) + 1));
              const dupCount = [...perClass.values()].filter((v) => v > 1).length;
              const periods = assigned.reduce((sum, r) => sum + (r.creditHours || 0), 0);
              return (
                <tr key={g.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top">
                  <td className="px-4 py-3 font-mono-numbers font-bold text-[#005A51] dark:text-teal-400">{g.rep.code}</td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-slate-900 dark:text-slate-100">{g.rep.nameSomali}</div>
                    <div className="text-[11px] font-arabic text-amber-700">{g.rep.nameArabic}</div>
                  </td>
                  <td className="px-3 py-3">
                    {assigned.length === 0 ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
                        <AlertTriangle className="w-3 h-3" /> Fasal looma qoondayn
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {assigned
                          .slice()
                          .sort((a, b) => a.classId.localeCompare(b.classId, undefined, { numeric: true }))
                          .map((r) => {
                            const c = classById.get(r.classId);
                            const sh = SHIFTS.find((x) => x.key === shiftOf(c));
                            const Icon = sh?.icon || Sun;
                            return (
                              <span
                                key={r.id}
                                title={`${classLabel(c)} · ${sh?.label} — ${teacherName(r.teacherId)} · ${r.creditHours} cashar`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                              >
                                <Icon className={`w-3 h-3 ${sh?.tone}`} />
                                <span className="font-semibold">{classLabel(c)}</span>
                                <span className="text-slate-400">·</span>
                                <span className="text-[#005A51] dark:text-teal-400">{teacherName(r.teacherId).split(' ').slice(0, 2).join(' ')}</span>
                              </span>
                            );
                          })}
                      </div>
                    )}
                    {dupCount > 0 && (
                      <div className="mt-1.5 text-[10px] text-red-600 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> {dupCount} fasal ayaa laba jeer leh maadadan. Riix "Wax ka beddel" kadibna Keydi si loo nadiifiyo.
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 text-center font-mono-numbers text-slate-700 dark:text-slate-200">
                    {periods}
                    <div className="text-[10px] text-slate-400">{assigned.length} fasal</div>
                  </td>
                  <td className="px-3 py-3 text-center font-mono-numbers">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">{g.rep.maxMarks}</span>
                    <span className="text-slate-400"> / </span>
                    <span className="font-bold text-emerald-700">{g.rep.passMarks}</span>
                  </td>
                  {canManage && (
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {confirmDeleteKey === g.key ? (
                        <div className="inline-flex items-center gap-1">
                          <button onClick={() => handleDeleteGroup(g)} className="px-2 py-0.5 text-[10px] font-bold bg-red-600 text-white rounded">
                            Hubi
                          </button>
                          <button onClick={() => setConfirmDeleteKey(null)} className="px-2 py-0.5 text-[10px] text-slate-600 bg-slate-100 rounded">
                            Maya
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openEdit(g)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#005A51] bg-teal-50 hover:bg-teal-100 rounded"
                          >
                            <Edit className="w-3 h-3" /> Wax ka beddel
                          </button>
                          <button
                            onClick={() => setConfirmDeleteKey(g.key)}
                            title="Tirtir maadada"
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {modalOpen && form && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-start sm:items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-5xl w-full border border-slate-200 dark:border-slate-800 text-xs my-6"
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#005A51]" />
                {editingKey ? `Wax ka beddel: ${form.nameSomali}` : 'Ku Dar Maado Cusub'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid lg:grid-cols-[300px_1fr]">
              {/* 1. Xogta maadada */}
              <div className="p-5 space-y-3 border-b lg:border-b-0 lg:border-r border-slate-100 dark:border-slate-800">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">1 · Maadada</p>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">Magaca Soomaaliga *</label>
                  <input
                    required
                    value={form.nameSomali}
                    onChange={(e) => setForm({ ...form, nameSomali: e.target.value })}
                    placeholder="tusaale: Fiqi"
                    className="w-full px-3 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">Magaca Carabiga</label>
                  <input
                    dir="rtl"
                    value={form.nameArabic}
                    onChange={(e) => setForm({ ...form, nameArabic: e.target.value })}
                    placeholder="الفقه"
                    className="w-full px-3 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg font-arabic"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">Koodhka</label>
                  <input
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    placeholder="FIQ"
                    className="w-full px-3 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg font-mono-numbers"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">Max Marks</label>
                    <input
                      type="number"
                      min={1}
                      value={form.maxMarks}
                      onChange={(e) => setForm({ ...form, maxMarks: Number(e.target.value) })}
                      className="w-full px-3 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">Pass Marks</label>
                    <input
                      type="number"
                      min={0}
                      value={form.passMarks}
                      onChange={(e) => setForm({ ...form, passMarks: Number(e.target.value) })}
                      className="w-full px-3 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                    />
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <p className="text-[11px] text-slate-500">Qiimaha caadiga ah ee fasal cusub la doorto:</p>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">Macallinka guud</label>
                    <select
                      value={form.teacherId}
                      onChange={(e) => setForm({ ...form, teacherId: e.target.value })}
                      className="w-full px-3 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                    >
                      <option value="">— Dooro macallin —</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">Casharo toddobaadkii</label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={form.creditHours}
                      onChange={(e) => setForm({ ...form, creditHours: Number(e.target.value) })}
                      className="w-full px-3 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={applyDefaultsToChecked}
                    disabled={checkedCount === 0}
                    className="w-full px-3 py-1.5 text-[11px] font-semibold text-[#005A51] bg-teal-50 hover:bg-teal-100 rounded-lg disabled:opacity-40"
                  >
                    Ku dabaq fasallada la doortay ({checkedCount})
                  </button>
                </div>
              </div>

              {/* 2. Fasallada (tick) */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">2 · Fasallada ay ka dhigato</p>
                  <span className="text-[11px] text-slate-500">
                    <CheckSquare className="w-3 h-3 inline -mt-0.5 mr-1 text-[#005A51]" />
                    {checkedCount} fasal · {totalPeriods} cashar/toddobaad
                  </span>
                </div>
                <div className="grid md:grid-cols-3 gap-3">
                  {SHIFTS.map((sh) => {
                    const list = sortedClasses.filter((c) => shiftOf(c) === sh.key);
                    if (list.length === 0) return null;
                    const allOn = list.every((c) => form.picks[c.id]?.checked);
                    const Icon = sh.icon;
                    return (
                      <div key={sh.key} className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                        <div className="flex items-center justify-between px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700">
                          <span className="font-bold flex items-center gap-1.5">
                            <Icon className={`w-3.5 h-3.5 ${sh.tone}`} /> {sh.label}
                          </span>
                          <button type="button" onClick={() => toggleShift(sh.key, !allOn)} className="text-[10px] font-semibold text-[#005A51] hover:underline">
                            {allOn ? 'Ka saar dhammaan' : 'Dooro dhammaan'}
                          </button>
                        </div>
                        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
                          {list.map((c) => {
                            const p = form.picks[c.id];
                            const on = !!p?.checked;
                            return (
                              <div key={c.id} className={`px-3 py-2 ${on ? 'bg-teal-50/60 dark:bg-teal-900/20' : ''}`}>
                                <label className="flex items-center gap-2 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={on}
                                    onChange={(e) => setPick(c.id, { checked: e.target.checked })}
                                    className="w-4 h-4 accent-[#005A51]"
                                  />
                                  <span className={`font-semibold ${on ? 'text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300'}`}>{classLabel(c)}</span>
                                </label>
                                {on && (
                                  <div className="mt-1.5 ml-6 grid grid-cols-[1fr_52px] gap-1.5">
                                    <select
                                      value={p.teacherId}
                                      onChange={(e) => setPick(c.id, { teacherId: e.target.value })}
                                      className="w-full px-2 py-1 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded text-[11px]"
                                    >
                                      <option value="">— Macallin —</option>
                                      {teachers.map((t) => (
                                        <option key={t.id} value={t.id}>
                                          {t.fullName}
                                        </option>
                                      ))}
                                    </select>
                                    <input
                                      type="number"
                                      min={0}
                                      max={30}
                                      title="Casharo toddobaadkii"
                                      value={p.periods}
                                      onChange={(e) => setPick(c.id, { periods: Number(e.target.value) })}
                                      className="w-full px-1.5 py-1 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded text-[11px] text-center"
                                    />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500">
                  Lambarka midigta waa tirada casharada toddobaadkii ee fasalkaas. Jadwalku (Timetable) wuxuu isticmaalaa si uu casharada u qorsheeyo.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-3 border-t border-slate-100 dark:border-slate-800">
              <button type="button" onClick={() => setModalOpen(false)} className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-lg">
                Ka noqo
              </button>
              <button type="submit" className="px-4 py-1.5 font-bold text-white bg-[#005A51] hover:bg-[#004841] rounded-lg">
                Keydi Maadada
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
