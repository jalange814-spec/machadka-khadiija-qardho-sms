/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Lock, Eye, EyeOff, ShieldCheck, Check, X, AlertCircle, Loader2, LogOut } from 'lucide-react';

/**
 * Shown when the account still uses a weak/initial password (e.g. "admin").
 * The user must choose a strong password before using the system.
 * Rules match the server: 8+ chars, letters AND numbers, not the username.
 */
export const ChangePasswordGate: React.FC = () => {
  const { currentUser, changeOwnPassword, logoutAccount, settings } = useApp();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const username = (currentUser?.username || '').toLowerCase();
  const rules = [
    { ok: next.length >= 8, label: 'Ugu yaraan 8 xaraf' },
    { ok: /[A-Za-z]/.test(next) && /[0-9]/.test(next), label: 'Xarfo iyo tirooyin labadaba' },
    { ok: next.length > 0 && !(username.length >= 3 && next.toLowerCase().includes(username)), label: 'Aan lahayn username-kaaga' },
    { ok: next.length > 0 && next !== current, label: 'Ka duwan furaha hadda' },
    { ok: next.length > 0 && next === confirm, label: 'Labada fure waa isku mid' },
  ];
  const allOk = rules.every((r) => r.ok) && current.length > 0;
  const strength = rules.slice(0, 3).filter((r) => r.ok).length + (/[^A-Za-z0-9]/.test(next) ? 1 : 0) + (next.length >= 12 ? 1 : 0);
  const strengthLabel = ['Aad u daciif', 'Daciif', 'Dhexdhexaad', 'Wanaagsan', 'Xoog leh', 'Aad u xoog badan'][strength];
  const strengthColor = ['bg-rose-500', 'bg-rose-500', 'bg-amber-500', 'bg-emerald-500', 'bg-emerald-500', 'bg-emerald-600'][strength];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allOk) return;
    setError(null);
    setSaving(true);
    const res = await changeOwnPassword(current, next);
    setSaving(false);
    if (!res.success) setError(res.message);
  };

  const input =
    'w-full h-11 pl-10 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-[#005A51]/30';

  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-slate-950 flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center mb-3">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Beddel Furahaaga Sirta ah</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Salaan {currentUser?.fullName}. Furahaagu waa mid fudud. Amniga awgiis, dooro fure xoog leh ka hor intaadan sii wadin.
          </p>
        </div>

        <form
          onSubmit={submit}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-lg p-6 space-y-4"
        >
          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {[
            { label: 'Furaha hadda', value: current, set: setCurrent, ph: 'Furaha aad hadda ku gashay' },
            { label: 'Furaha cusub', value: next, set: setNext, ph: 'tusaale: Buug-Cusub27' },
            { label: 'Ku celi furaha cusub', value: confirm, set: setConfirm, ph: 'Mar kale qor' },
          ].map((f) => (
            <div key={f.label}>
              <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1.5">
                {f.label}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={show ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={f.value}
                  onChange={(e) => {
                    f.set(e.target.value);
                    setError(null);
                  }}
                  placeholder={f.ph}
                  className={input}
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  aria-label={show ? 'Qari' : 'Muuji'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          ))}

          {next && (
            <div>
              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className={`h-full ${strengthColor} transition-all`} style={{ width: `${(strength / 5) * 100}%` }} />
              </div>
              <p className="mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">Xoogga: {strengthLabel}</p>
            </div>
          )}

          <ul className="space-y-1">
            {rules.map((r) => (
              <li
                key={r.label}
                className={`flex items-center gap-2 text-xs ${r.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}
              >
                {r.ok ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                {r.label}
              </li>
            ))}
          </ul>

          <button
            type="submit"
            disabled={!allOk || saving}
            className="w-full h-11 rounded-xl bg-[#005A51] hover:bg-[#004841] text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Keydi Furaha Cusub
          </button>
          <button
            type="button"
            onClick={logoutAccount}
            className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-rose-600"
          >
            <LogOut className="w-3.5 h-3.5" />
            Ka bax
          </button>
        </form>
        <p className="mt-4 text-center text-[11px] text-slate-400">{settings.institutionName}</p>
      </div>
    </div>
  );
};
