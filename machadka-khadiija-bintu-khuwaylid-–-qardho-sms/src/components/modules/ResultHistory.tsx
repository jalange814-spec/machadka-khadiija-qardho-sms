import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { StudentResultView, sheetRows } from './ResultSheet';
import { ArrowLeft, History, RotateCcw, Search, UserX } from 'lucide-react';

/**
 * Natiijooyinka arday kasta: sanadka hadda iyo sanadihii hore, xitaa ardaydii dugsiga ka tagtay ama la tirtiray.
 */

interface Person {
  id: string;
  fullName: string;
  arabicName: string;
  status: string;
  classId: string;
  className: string;
  years: string[];
}
interface YearResult {
  year: string;
  current: boolean;
  className: string;
  toClass: string;
  exams: { id: string; title: string; got: number; max: number; pct: number }[];
  subjects: { id: string; nameSomali?: string; nameArabic?: string; marks: ({ got: number; max: number; remarks?: string } | null)[] }[];
  got: number;
  max: number;
  pct: number;
  attendance: { present: number; absent: number; late: number; excused: number } | null;
}
export interface MissingArchive {
  year: string;
  marks: number;
  liveMarks: number;
}

const card = 'bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 text-xs';
const pct1 = (n: number) => `${Math.round(n * 10) / 10}%`;
const STATUS: Record<string, string> = {
  Active: 'Hadda dhigta',
  Withdrawn: 'Ka baxay',
  Dropped: 'Ka baxay',
  Suspended: 'La joojiyay',
  Alumni: 'Qalin-jabiyey',
  Transferred: 'Wareejin',
  Deleted: 'La tirtiray',
};

/** Digniin + badhan: sanad la xiray oo natiijadiisu nidaamka ka maqan tahay. */
export const RestoreResultsBanner: React.FC<{ archives: MissingArchive[] }> = ({ archives }) => {
  const { apiFetch, showToast, currentUser } = useApp();
  const [busy, setBusy] = useState('');
  const missing = archives.filter((a) => a.marks > 0 && a.liveMarks === 0);
  if (missing.length === 0) return null;

  const restore = async (a: MissingArchive) => {
    if (
      !window.confirm(
        `Natiijada sanadka ${a.year} (${a.marks} buundo) nidaamka ku soo celi?\n\nArdayda la dalacsiiyay fasalladooda cusub ayay ku sii jirayaan.`
      )
    )
      return;
    setBusy(a.year);
    try {
      const res = await apiFetch(`/api/year-archives/${encodeURIComponent(a.year)}/restore-results`, { method: 'POST' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || 'Lama soo celin karin.');
        return;
      }
      showToast(`Natiijada ${a.year} waa la soo celiyay (${d.restored} buundo).`);
      setTimeout(() => window.location.reload(), 900);
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      {missing.map((a) => (
        <div
          key={a.year}
          className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-900/20 text-xs text-amber-900 dark:text-amber-100"
        >
          <div className="flex-1">
            <div className="font-bold text-sm">Natiijada sanadka {a.year} kaydka ayay ku jirtaa</div>
            <div className="mt-0.5">
              {a.marks} buundo waa badbaado, laakiin qaybta imtixaannada iyo bogga ardayga kama muuqato.
              {currentUser?.role === 'Super Admin' ? ' Hal riix ku soo celi.' : ' Super Admin-ka ayaa soo celin kara.'}
            </div>
          </div>
          {currentUser?.role === 'Super Admin' && (
            <button
              disabled={busy === a.year}
              onClick={() => restore(a)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#005A51] text-white font-bold disabled:opacity-40"
            >
              <RotateCcw className="w-4 h-4" /> {busy === a.year ? 'Waa la soo celinayaa…' : `Soo celi natiijada ${a.year}`}
            </button>
          )}
        </div>
      ))}
    </>
  );
};

export const ResultHistory: React.FC = () => {
  const { apiFetch, showToast } = useApp();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [years, setYears] = useState<string[]>([]);
  const [archives, setArchives] = useState<MissingArchive[]>([]);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [who, setWho] = useState<'all' | 'active' | 'former'>('all');
  const [year, setYear] = useState('');
  const [selected, setSelected] = useState<Person | null>(null);
  const [results, setResults] = useState<YearResult[] | null>(null);

  useEffect(() => {
    apiFetch('/api/exam-results/people')
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || '');
        setPeople(Array.isArray(d.people) ? d.people : []);
        setYears(Array.isArray(d.years) ? d.years : []);
      })
      .catch((e: Error) => {
        setPeople([]);
        setError(e.message || 'Liiska ardayda lama soo dejin karin. Mar kale isku day.');
      });
    apiFetch('/api/year-archives')
      .then((r) => (r.ok ? r.json() : { archives: [] }))
      .then((d) => setArchives(Array.isArray(d.archives) ? d.archives : []))
      .catch(() => setArchives([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const open = async (p: Person) => {
    setSelected(p);
    setResults(null);
    const r = await apiFetch(`/api/exam-results/people/${encodeURIComponent(p.id)}`).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) {
      showToast(d.error || 'Natiijada lama soo dejin karin.');
      setSelected(null);
      return;
    }
    setResults(Array.isArray(d.results) ? d.results : []);
  };

  const formerCount = (people || []).filter((p) => p.status !== 'Active').length;
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (people || []).filter((p) => {
      if (who === 'active' && p.status !== 'Active') return false;
      if (who === 'former' && p.status === 'Active') return false;
      if (year && !p.years.includes(year)) return false;
      return !t || p.fullName.toLowerCase().includes(t) || p.id.toLowerCase().includes(t) || (p.arabicName || '').includes(q.trim());
    });
  }, [people, q, who, year]);

  if (selected) {
    return (
      <div className="space-y-4">
        <button
          onClick={() => setSelected(null)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          <ArrowLeft className="w-4 h-4" /> Ku noqo liiska
        </button>
        <div className={card}>
          <div className="text-base font-bold text-slate-900 dark:text-slate-100">{selected.fullName}</div>
          {selected.arabicName && (
            <div className="text-slate-500 text-left" dir="rtl">
              {selected.arabicName}
            </div>
          )}
          <div className="text-slate-500 mt-1">
            {selected.id} · {STATUS[selected.status] || selected.status}
            {selected.className ? ` · Fasalka hadda: ${selected.className}` : ''}
          </div>
        </div>
        {!results && <div className={`${card} text-slate-500`}>Waa la soo dejinayaa…</div>}
        {results && results.length === 0 && (
          <div className={`${card} text-slate-500`}>Ardaygan buundo lama galin sanad kasta oo nidaamka ku jira.</div>
        )}
        {results?.map((r) => {
          const total = sheetRows(r);
          return (
          <div key={r.year} className={`${card} space-y-3`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-sm font-extrabold text-[#005A51] dark:text-teal-400">
                  Sanadka {r.year}
                  {r.current ? ' (hadda)' : ''}
                </div>
                <div className="text-slate-600 dark:text-slate-300 mt-0.5">Fasalka: {r.className || '—'}</div>
                {r.toClass && <div className="text-emerald-700 mt-0.5">↑ U gudbay: {r.toClass}</div>}
              </div>
              <div className="text-right">
                <div className={`text-2xl font-extrabold ${total.pct >= 50 ? 'text-emerald-700' : 'text-rose-600'}`}>{pct1(total.pct)}</div>
                <div className="text-[11px] text-slate-500">
                  {total.got} / {total.max}
                </div>
              </div>
            </div>
            <StudentResultView
              source={r}
              student={selected}
              className={r.className}
              year={r.year}
              note={
                r.attendance && (
                  <span className="text-slate-500">
                    Xaadirin: joogay {r.attendance.present} · maqnaa {r.attendance.absent} · daahay {r.attendance.late} · fasax{' '}
                    {r.attendance.excused}
                  </span>
                )
              }
            />
          </div>
          );
        })}
      </div>
    );
  }

  const seg = (on: boolean) =>
    `px-3 py-2 rounded-lg font-semibold border ${
      on ? 'bg-[#005A51] text-white border-[#005A51]' : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
    }`;

  return (
    <div className="space-y-4">
      <RestoreResultsBanner archives={archives} />
      <div className={`${card} space-y-3`}>
        <div>
          <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <History className="w-4 h-4 text-[#005A51]" /> Natiijooyinka ardayda: hadda iyo kuwii hore
          </h4>
          <p className="text-slate-500 mt-1">Raadi arday kasta, xitaa kuwa dugsiga ka tagay, si aad u aragto natiijadiisa sanad kasta.</p>
        </div>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Magaca ama aqoonsiga ardayga…"
            className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg text-slate-800 dark:text-slate-100"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setWho('all')} className={seg(who === 'all')}>
            Dhammaan
          </button>
          <button onClick={() => setWho('active')} className={seg(who === 'active')}>
            Hadda dhigta
          </button>
          <button onClick={() => setWho('former')} className={seg(who === 'former')}>
            Ka tagay ({formerCount})
          </button>
          {years.length > 1 && (
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="px-3 py-2 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg font-semibold text-slate-700 dark:text-slate-200"
            >
              <option value="">Sanad kasta</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  Sanadka {y}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className={card}>
        {!people ? (
          <div className="text-slate-500">Waa la soo dejinayaa…</div>
        ) : error ? (
          <div className="text-rose-600">{error}</div>
        ) : list.length === 0 ? (
          <div className="text-slate-500 flex items-center gap-2">
            <UserX className="w-4 h-4" /> Arday sidaas ah lama helin.
          </div>
        ) : (
          <>
            <div className="text-slate-500 mb-2">{list.length} arday</div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {list.slice(0, 60).map((p) => (
                <button key={p.id} onClick={() => open(p)} className="w-full flex items-center justify-between gap-3 py-2.5 text-left">
                  <span className="min-w-0">
                    <span className="block font-semibold text-sm text-slate-800 dark:text-slate-100 truncate">{p.fullName}</span>
                    <span className="block text-[11px] text-slate-500 truncate">
                      {p.id}
                      {p.status !== 'Active' ? ` · ${STATUS[p.status] || p.status}` : ''}
                      {p.className ? ` · ${p.className}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 flex flex-wrap justify-end gap-1">
                    {p.years.length === 0 ? (
                      <span className="text-[11px] text-slate-400">Natiijo ma leh</span>
                    ) : (
                      p.years.map((y) => (
                        <span key={y} className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold">
                          {y}
                        </span>
                      ))
                    )}
                  </span>
                </button>
              ))}
            </div>
            {list.length > 60 && <div className="text-slate-500 mt-2">60-ka hore ayaa muuqda. Qor magaca si aad u yarayso liiska.</div>}
          </>
        )}
      </div>
    </div>
  );
};
