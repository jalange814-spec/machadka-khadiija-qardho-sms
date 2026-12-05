/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { MessageCircle, Send, CheckCircle, AlertCircle, ExternalLink } from 'lucide-react';

/** Lambarka Soomaaliya u beddel qaabka caalamiga ah (252XXXXXXXXX). */
function toWhatsAppNumber(raw: string): string {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('252')) return d;
  if (d.startsWith('0')) d = d.slice(1);
  return d.length >= 7 && d.length <= 10 ? `252${d}` : d;
}

/**
 * Super Admin / Administrator: fariin WhatsApp ah u dir macallimiinta.
 * Haddii WhatsApp Cloud API la dejiyay, fariintu si toos ah ayay ugu dhacdaa.
 * Haddii kale, link-yo wa.me ah ayaa la bixiyaa (WhatsApp ayaa furmaya, adiga ayaa riixaya Send).
 */
export const WhatsAppTeachersPanel: React.FC = () => {
  const { teachers, currentRole, getWhatsAppStatus, sendWhatsAppToTeachers } = useApp();
  const canUse = currentRole === 'Super Admin' || currentRole === 'Administrator';

  const activeTeachers = useMemo(
    () => teachers.filter((t) => t.status !== 'Resigned' && String(t.phone || '').replace(/\D/g, '').length >= 7),
    [teachers]
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<{ configured: boolean; templateMode: boolean } | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<
    { sent: number; total: number; results: { id: string; name: string; phone: string; ok: boolean; error?: string }[] } | null
  >(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!canUse) return;
    getWhatsAppStatus().then(setStatus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUse]);

  if (!canUse) return null;

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const chosen = activeTeachers.filter((t) => selected.has(t.id));

  const handleSend = async () => {
    setError('');
    setResult(null);
    if (!message.trim() || chosen.length === 0) {
      setError('Dooro macallimiinta oo qor fariinta.');
      return;
    }
    setSending(true);
    const res = await sendWhatsAppToTeachers(
      chosen.map((t) => t.id),
      message.trim()
    );
    setSending(false);
    if (res.ok) {
      setResult({ sent: res.sent, total: res.total, results: res.results });
    } else {
      setError(res.error);
    }
  };

  const waLink = (phone: string) =>
    `https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(message.trim())}`;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-900 shadow-2xs overflow-hidden text-xs">
      <div className="px-4 py-3 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageCircle className="w-5 h-5 text-emerald-600" />
          <div>
            <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">U dir WhatsApp macallimiinta</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {status === null
                ? 'Waa la hubinayaa…'
                : status.configured
                ? 'Toos ah: fariintu isla markiiba waxay ku dhacaysaa WhatsApp-ka macallinka.'
                : 'WhatsApp API weli lama dejin: link ayaa kuu furmaya, adiga ayaa riixaya Send.'}
            </p>
          </div>
        </div>
        <span
          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
            status?.configured
              ? 'bg-emerald-600 text-white'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
          }`}
        >
          {status?.configured ? 'API: Diyaar' : 'API: Lama dejin'}
        </span>
      </div>

      <div className="p-4 grid md:grid-cols-2 gap-4">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Macallimiinta ({selected.size}/{activeTeachers.length})
            </span>
            <span className="flex gap-2">
              <button
                type="button"
                onClick={() => setSelected(new Set(activeTeachers.map((t) => t.id)))}
                className="text-[#005A51] dark:text-teal-300 font-semibold underline"
              >
                Dhammaan
              </button>
              <button
                type="button"
                onClick={() => setSelected(new Set())}
                className="text-slate-500 font-semibold underline"
              >
                Ka saar
              </button>
            </span>
          </div>
          <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
            {activeTeachers.length === 0 && (
              <p className="p-3 text-slate-400">Macallin taleefan leh lama helin.</p>
            )}
            {activeTeachers.map((t) => (
              <label key={t.id} className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60">
                <input
                  type="checkbox"
                  checked={selected.has(t.id)}
                  onChange={() => toggle(t.id)}
                  className="rounded border-slate-300 text-emerald-600"
                />
                <span className="flex-1 font-medium text-slate-800 dark:text-slate-100">{t.fullName}</span>
                <span className="font-mono-numbers text-slate-500">{t.phone}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label className="font-semibold text-slate-700 dark:text-slate-300">Fariinta</label>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={6}
            maxLength={1000}
            placeholder="Tusaale: Kulanka macallimiinta waa berri 8:00 subaxnimo."
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          />
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>{message.length}/1000</span>
            {status?.templateMode && <span>Waxaa la isticmaalayaa template-ka la oggolaaday</span>}
          </div>

          {status?.configured ? (
            <button
              type="button"
              disabled={sending || chosen.length === 0 || !message.trim()}
              onClick={handleSend}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {sending ? 'Waa la dirayaa…' : `U dir ${chosen.length} macallin`}
            </button>
          ) : (
            <div className="space-y-1.5">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Guji macallin kasta: WhatsApp ayaa ku furmaya isagoo fariinta ku qoran tahay, kadibna riix Send.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {chosen.map((t) => (
                  <a
                    key={t.id}
                    href={message.trim() ? waLink(t.phone) : undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold border ${
                      message.trim()
                        ? 'border-emerald-300 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                        : 'border-slate-200 text-slate-400 pointer-events-none'
                    }`}
                  >
                    <ExternalLink className="w-3 h-3" />
                    {t.fullName}
                  </a>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-1.5 text-rose-600">
              <AlertCircle className="w-4 h-4" /> {error}
            </div>
          )}
          {result && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 space-y-1">
              <div className="font-bold text-slate-800 dark:text-slate-100">
                {result.sent}/{result.total} ayaa la diray
              </div>
              {result.results.map((r) => (
                <div key={r.id} className="flex items-center gap-1.5">
                  {r.ok ? (
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                  )}
                  <span className="text-slate-700 dark:text-slate-300">{r.name}</span>
                  {!r.ok && <span className="text-rose-600">({r.error})</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
