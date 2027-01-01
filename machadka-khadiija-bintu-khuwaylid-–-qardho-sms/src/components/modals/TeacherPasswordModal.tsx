/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Copy, Eye, EyeOff, Key, RefreshCw, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { UserAccount } from '../../types';

/** Isla shuruudaha server-ka (passwordPolicyError), si khaladku foomka uga muuqdo. */
function passwordError(pw: string, username: string): string | null {
  if (pw.length < 8) return 'Furaha waa inuu ahaadaa ugu yaraan 8 xaraf.';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Furaha waa inuu leeyahay xarfo IYO tirooyin (tusaale: Buug2027).';
  if (username.length >= 3 && pw.toLowerCase().includes(username.toLowerCase())) {
    return 'Furaha yaanu ku jirin username-ka macallinka.';
  }
  return null;
}

/** Maamulaha: beddel password-ka hal macallin, adigoo Settings aadin. */
export const TeacherPasswordModal: React.FC<{
  account: UserAccount;
  teacherName: string;
  onClose: () => void;
}> = ({ account, teacherName, onClose }) => {
  const { resetUserAccountPassword, generateTempPassword } = useApp();
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [forceChange, setForceChange] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<{ password: string; forced: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = password.trim();
    const problem = passwordError(clean, account.username);
    setError(problem || '');
    if (problem) return;
    setBusy(true);
    const ok = await resetUserAccountPassword(account.id, clean, forceChange);
    setBusy(false);
    if (ok) setSaved({ password: clean, forced: forceChange });
    else setError('Password-ka lama beddelin. Mid kale isku day.');
  };

  const handleGenerate = async () => {
    setError('');
    setBusy(true);
    const pw = await generateTempPassword(account.id);
    setBusy(false);
    if (pw) setSaved({ password: pw, forced: true });
    else setError('Password cusub lama samayn. Mar kale isku day.');
  };

  const handleCopy = async () => {
    if (!saved) return;
    try {
      await navigator.clipboard.writeText(`Username: ${account.username}\nPassword: ${saved.password}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Beddel password-ka macallinka"
        className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-sm w-full border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm flex items-center gap-1.5">
            <Key className="w-4 h-4 text-[#FCA700]" />
            Beddel Password-ka Macallinka
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Xir"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
          <div className="font-bold text-slate-900 dark:text-slate-100">{teacherName}</div>
          <div className="text-[11px] font-mono-numbers text-[#005A51] dark:text-teal-400">
            Username: {account.username}
          </div>
        </div>

        {saved ? (
          <div className="space-y-3">
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
              <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-semibold mb-1">
                Waa la beddelay. Password-ka cusub:
              </div>
              <div className="flex items-center justify-between gap-2">
                <code className="text-lg font-bold font-mono-numbers text-slate-900 dark:text-slate-100 break-all">
                  {saved.password}
                </code>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-300 text-emerald-800 dark:text-emerald-200 shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" /> {copied ? 'Waa la koobiyey' : 'Koobi'}
                </button>
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1.5">
                Macallinka u dir. Password-kii hore ma shaqeeyo.
                {saved.forced && ' Marka uu galo waa inuu mid u gaar ah samaystaa.'}
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 min-h-[40px] font-bold text-white bg-[#005A51] hover:bg-[#004841] rounded-lg"
              >
                Dhammee
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-3">
            <div>
              <label htmlFor="teacher-new-password" className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                Password-ka cusub:
              </label>
              <div className="relative">
                <input
                  id="teacher-new-password"
                  type={visible ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError('');
                  }}
                  className="w-full pl-3 pr-10 py-2 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg focus:ring-1 focus:ring-[#005A51]"
                />
                <button
                  type="button"
                  onClick={() => setVisible((v) => !v)}
                  aria-label={visible ? 'Qari password-ka' : 'Muuji password-ka'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Ugu yaraan 8 xaraf, xarfo iyo tirooyin isku jira.
              </p>
              {error && (
                <p role="alert" className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-1">
                  {error}
                </p>
              )}
            </div>

            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={forceChange}
                onChange={(e) => setForceChange(e.target.checked)}
                className="rounded border-slate-300 text-[#005A51]"
              />
              <span>Macallinku ha beddelo marka uu soo galo</span>
            </label>

            <button
              type="button"
              disabled={busy}
              onClick={handleGenerate}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Nidaamku ha sameeyo password cusub
            </button>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 min-h-[40px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              >
                Ka noqo
              </button>
              <button
                type="submit"
                disabled={busy || !password.trim()}
                className="px-4 py-2 min-h-[40px] font-bold text-white bg-[#005A51] hover:bg-[#004841] rounded-lg disabled:opacity-50"
              >
                {busy ? 'Waa la kaydinayaa…' : 'Beddel'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
