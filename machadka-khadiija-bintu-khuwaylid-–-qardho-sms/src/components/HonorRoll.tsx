/**
 * Liiska Sharafta – 10-ka arday ee ugu sarreeya machadka.
 * Waxaa laga soo qaadaa /api/honor-roll (imtixaannada la shaaciyay oo keliya).
 */
import React, { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface HonorRow {
  rank: number;
  studentId: string;
  fullName: string;
  arabicName?: string;
  gender: 'Male' | 'Female';
  className: string;
  shift: string;
  percentage: number;
}

/** Bogga hore: 10 maalmood oo keliya (18–27 Dec 2026, waqtiga Soomaaliya). Bogga gaarka ah had iyo jeer wuu muuqdaa. */
export const HONOR_ROLL_HOME_UNTIL = Date.parse('2026-12-28T00:00:00+03:00');
export const honorRollOnHome = () => Date.now() < HONOR_ROLL_HOME_UNTIL;

const SHIFT_SO: Record<string, string> = { Subax: 'Subax', Galab: 'Galab', Habeen: 'Habeen' };

export function HonorRoll({ temporary = false }: { temporary?: boolean }) {
  const { apiFetch } = useApp();
  const [rows, setRows] = useState<HonorRow[] | null>(null);
  const [error, setError] = useState(false);

  const hidden = temporary && !honorRollOnHome();
  useEffect(() => {
    if (hidden) return;
    let alive = true;
    apiFetch('/api/honor-roll')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => alive && setRows(Array.isArray(d?.top) ? d.top : []))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [apiFetch, hidden]);

  if (hidden || error || (rows && rows.length === 0)) return null;

  const avatar = (r: HonorRow) =>
    r.gender === 'Male' || r.shift === 'Habeen' ? '/assets/honor/thobe.jpg' : '/assets/honor/niqab.jpg';

  return (
    <section className="rounded-2xl overflow-hidden border border-[#005A51]/20 shadow-sm bg-gradient-to-br from-[#003F39] via-[#005A51] to-[#00897B] text-white">
      <div className="px-5 pt-5 pb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#FCA700] text-[#003F39] flex items-center justify-center shadow">
            <Trophy className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold leading-tight">Top 10 Ardayda ugu sarreysa</h2>
            <p className="text-xs text-teal-100">Natiijada Imtixaanka 2026 • مبروك للأوائل</p>
          </div>
        </div>
      </div>

      {!rows ? (
        <div className="px-5 pb-5 grid grid-cols-2 sm:grid-cols-5 gap-3">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-40 rounded-xl bg-white/10 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="px-4 pb-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {rows.map((r) => {
            const top3 = r.rank <= 3;
            return (
              <div
                key={r.studentId}
                className={`relative bg-white text-slate-900 rounded-xl p-3 pt-4 flex flex-col items-center text-center shadow ${
                  top3 ? 'ring-4 ring-[#FCA700]' : ''
                }`}
              >
                <span
                  className={`absolute top-2 left-2 w-7 h-7 rounded-full text-xs font-extrabold flex items-center justify-center ${
                    top3 ? 'bg-[#FCA700] text-[#003F39]' : 'bg-[#005A51] text-white'
                  }`}
                >
                  {r.rank}
                </span>
                <img
                  src={avatar(r)}
                  alt=""
                  className={`w-16 h-16 rounded-full object-cover border-4 ${top3 ? 'border-[#FCA700]' : 'border-[#00897B]'}`}
                  loading="lazy"
                />
                <span className="-mt-3 px-3 py-0.5 rounded-full bg-[#003F39] text-[#FCA700] text-sm font-extrabold font-mono-numbers">
                  {r.percentage.toFixed(1)}%
                </span>
                <div className="mt-2 text-[13px] font-bold leading-tight">{r.fullName}</div>
                {r.arabicName && (
                  <div className="text-[11px] font-arabic text-amber-700 leading-tight" dir="rtl">
                    {r.arabicName}
                  </div>
                )}
                <div className="mt-1 text-[11px] text-[#00897B] font-medium leading-tight">
                  <span dir="rtl">{r.className}</span> • {SHIFT_SO[r.shift] || r.shift}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default HonorRoll;
