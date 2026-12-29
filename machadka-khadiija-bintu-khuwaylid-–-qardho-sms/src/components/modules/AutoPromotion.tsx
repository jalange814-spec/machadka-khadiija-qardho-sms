import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { SchoolClass } from '../../types';
import { Sparkles, CheckCircle2, XCircle, MinusCircle } from 'lucide-react';

/**
 * Dalacsiin toos ah oo ku salaysan natiijada imtixaanka:
 * ardayga boqolleydiisu (imtixaannada la doortay, maadooyinka oo dhan) >= heerka gudbitaanka
 * waxaa loo wareejiyaa fasalka xiga (isla xilliga). Kuwa dhacay fasalkooda ayay ku harayaan.
 */

export const LADDER = [
  'الحضانة',
  'الصف الأول',
  'الصف الثاني',
  'الصف الثالث',
  'الصف الرابع',
  'الصف الخامس',
  'الصف السادس',
  'الصف السابع',
  'الصف الثامن',
  'المستوى الأول الثانوي',
  'المستوى الثاني الثانوي',
  'المستوى الثالث الثانوي',
  'المستوى الرابع الثانوي',
  'المستوى الخامس الثانوي',
  'المستوى السادس الثانوي',
];

export const levelOf = (c: SchoolClass) => {
  const n = c.name.replace(/\(.*?\)/g, '').replace(/wiilal|gabdho/gi, '').trim();
  // magaca ugu dheer ee ku jira (si "الصف السادس" uusan ula mid noqon "المستوى السادس الثانوي")
  let best = -1;
  let bestLen = 0;
  LADDER.forEach((l, i) => {
    if (n.includes(l) && l.length > bestLen) {
      best = i;
      bestLen = l.length;
    }
  });
  return best >= 0 ? best : numericLevel(n);
};

/** Dugsiyada magacyadoodu tiro yihiin: "Fasalka 3aad", "Grade 7", "Form 2" (= 8 + 2), "Xadaano" (= 0). */
const numericLevel = (name: string) => {
  if (/[\u0600-\u06FF]/.test(name)) return -1;
  if (/xad+aano|nursery|\bkg\b|rawdh?a|roudha/i.test(name)) return 0;
  const m = /\d{1,2}/.exec(name);
  if (!m) return -1;
  return Number(m[0]) + (/form|sare|secondary/i.test(name) ? 8 : 0);
};

export const isBoys = (c: SchoolClass) => /wiil/i.test(c.name);

export const AutoPromotion: React.FC = () => {
  const { allClasses, students, exams, marks, promoteStudents, updateClass, showToast } = useApp();

  const [examIds, setExamIds] = useState<string[]>(exams.slice(-2).map((e) => e.id));
  const [passPct, setPassPct] = useState(50);
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const label = (c?: SchoolClass) => (c ? `${c.name} (${c.section}) · ${c.shift || 'Subax'}` : '—');

  const defaultTarget = (c: SchoolClass) => {
    const lv = levelOf(c);
    if (lv < 0) return '';
    const cands = allClasses
      .filter((x) => x.id !== c.id && (x.shift || 'Subax') === (c.shift || 'Subax') && levelOf(x) > lv && isBoys(x) === isBoys(c))
      .sort((a, b) => levelOf(a) - levelOf(b) || Number(b.section === c.section) - Number(a.section === c.section));
    return cands[0]?.id || '';
  };

  const rows = useMemo(() => {
    const ids = new Set(examIds);
    const byStudent = new Map<string, { got: number; max: number }>();
    marks.forEach((m) => {
      if (!ids.has(m.examId)) return;
      const cur = byStudent.get(m.studentId) || { got: 0, max: 0 };
      const ex = exams.find((e) => e.id === m.examId);
      cur.got += Number(m.marksObtained) || 0;
      cur.max += Number(m.maxMarks) || ex?.maxMarks || 0;
      byStudent.set(m.studentId, cur);
    });
    return allClasses
      .map((c) => {
        const studs = students.filter((s) => s.classId === c.id && s.status === 'Active');
        const res = studs.map((s) => {
          const r = byStudent.get(s.id);
          const pct = r && r.max > 0 ? (r.got / r.max) * 100 : null;
          return { s, pct, pass: pct !== null && pct >= passPct };
        });
        return { c, res, target: targets[c.id] ?? defaultTarget(c) };
      })
      .filter((r) => r.res.length > 0)
      .sort((a, b) => levelOf(b.c) - levelOf(a.c)); // kan ugu sarreeya marka hore si aysan isku dhex galin
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allClasses, students, marks, exams, examIds, passPct, targets]);

  const totals = rows.reduce(
    (a, r) => {
      r.res.forEach((x) => {
        if (x.pct === null) a.none++;
        else if (x.pass) a.pass += r.target ? 1 : 0;
        else a.fail++;
      });
      return a;
    },
    { pass: 0, fail: 0, none: 0 }
  );

  const run = async () => {
    if (examIds.length === 0) {
      showToast('Dooro imtixaannada.');
      return;
    }
    setBusy(true);
    let moved = 0;
    try {
      // fasalka ugu sarreeya marka hore: ardayda la soo dalacsiiyay mar labaad lama dalacsiinayo
      for (const r of rows) {
        if (!r.target) continue;
        const ids = r.res.filter((x) => x.pass).map((x) => x.s.id);
        if (ids.length === 0) continue;
        const tgt = allClasses.find((c) => c.id === r.target);
        if (tgt && tgt.isActive === false) updateClass(tgt.id, { isActive: true });
        await promoteStudents(r.c.id, r.target, ids);
        moved += ids.length;
      }
      setDone(`${moved} arday ayaa loo dalacsiiyay fasallada xiga.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-xs space-y-4">
      <div>
        <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-500" /> Dalacsiin Toos ah (natiijada imtixaanka)
        </h4>
        <p className="text-slate-500 mt-1">
          Marka imtixaannada la dhammeeyo: ardayga boqolleydiisu (imtixaannada hoose, dhammaan maadooyinka) gaarto heerka gudbitaanka waxaa si
          toos ah loogu wareejinayaa fasalka xiga ee isla xilliga. Kuwa dhacay iyo kuwa aan natiijo lahayn fasalkooda ayay ku harayaan.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <div>
          <div className="font-semibold text-slate-600 mb-1">Imtixaannada (isugeyn):</div>
          <div className="flex flex-wrap gap-1.5">
            {exams.map((e) => (
              <button
                key={e.id}
                onClick={() => setExamIds((p) => (p.includes(e.id) ? p.filter((x) => x !== e.id) : [...p, e.id]))}
                className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold ${
                  examIds.includes(e.id) ? 'bg-[#005A51] text-white border-[#005A51]' : 'border-slate-300 text-slate-600'
                }`}
              >
                {e.title}
              </button>
            ))}
          </div>
        </div>
        <label>
          <div className="font-semibold text-slate-600 mb-1">Heerka gudbitaanka (%)</div>
          <input
            type="number"
            min={1}
            max={100}
            value={passPct}
            onChange={(e) => setPassPct(Math.max(1, Math.min(100, Number(e.target.value) || 50)))}
            className="w-20 px-2 py-1 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg"
          />
        </label>
        <div className="flex gap-3 text-[11px] font-semibold">
          <span className="text-emerald-700">Gudbay: {totals.pass}</span>
          <span className="text-rose-600">Dhacay: {totals.fail}</span>
          <span className="text-slate-500">Natiijo ma leh: {totals.none}</span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-700">
            <tr>
              <th className="py-2 pr-3">Fasalka hadda</th>
              <th className="py-2 pr-3">Arday</th>
              <th className="py-2 pr-3">Gudbay / Dhacay / Ma leh</th>
              <th className="py-2 pr-3">Loo dalacsiinayo</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ c, res, target }) => {
              const p = res.filter((x) => x.pass).length;
              const f = res.filter((x) => x.pct !== null && !x.pass).length;
              const n = res.filter((x) => x.pct === null).length;
              return (
                <tr key={c.id} className="border-b border-slate-100 dark:border-slate-800 align-top">
                  <td className="py-2 pr-3 font-semibold text-slate-800 dark:text-slate-100">{label(c)}</td>
                  <td className="py-2 pr-3">{res.length}</td>
                  <td className="py-2 pr-3">
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <CheckCircle2 className="w-3 h-3" />
                      {p}
                    </span>{' '}
                    <span className="inline-flex items-center gap-1 text-rose-600 ml-2">
                      <XCircle className="w-3 h-3" />
                      {f}
                    </span>{' '}
                    <span className="inline-flex items-center gap-1 text-slate-400 ml-2">
                      <MinusCircle className="w-3 h-3" />
                      {n}
                    </span>
                    {f > 0 && (
                      <div className="text-[10px] text-rose-500 mt-1">
                        Dhacay: {res.filter((x) => x.pct !== null && !x.pass).map((x) => `${x.s.fullName} (${Math.round(x.pct || 0)}%)`).join(', ')}
                      </div>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    <select
                      value={target}
                      onChange={(e) => setTargets((t) => ({ ...t, [c.id]: e.target.value }))}
                      className="px-2 py-1 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg max-w-[240px]"
                    >
                      <option value="">— Ha dalacsiin (fasalka ugu dambeeya / qalin-jabin) —</option>
                      {allClasses
                        .filter((x) => x.id !== c.id)
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {label(x)}
                            {x.isActive === false ? ' (la furayaa)' : ''}
                          </option>
                        ))}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {done && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">{done}</div>}

      <div className="flex justify-end">
        <button
          disabled={busy || totals.pass === 0}
          onClick={() => {
            if (window.confirm(`${totals.pass} arday ayaa loo dalacsiinayaa fasallada xiga. Ma hubtaa?`)) run();
          }}
          className="px-4 py-2 font-bold text-white bg-[#005A51] hover:bg-[#00473f] rounded-lg disabled:opacity-40"
        >
          {busy ? 'Waa la dalacsiinayaa…' : `Dalacsii ${totals.pass} arday ee gudbay`}
        </button>
      </div>
    </div>
  );
};
