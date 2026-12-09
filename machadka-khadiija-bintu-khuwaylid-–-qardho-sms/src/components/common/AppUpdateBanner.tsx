import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

/**
 * App-ka Android (APK): bogagga iyo xogta si toos ah ayay u cusboonaadaan (waxay ka yimaadaan website-ka).
 * Marka APK cusub (isbeddel qalabka ah) la daabaco, tani waxay u sheegaysaa isticmaalaha oo siinaysaa link.
 */
const REPO = 'jalange814-spec/machadka-khadiija-qardho-sms';
const DOWNLOAD_URL = `https://github.com/${REPO}/releases/latest/download/Machadka-Khadiija.apk`;
const DISMISS_KEY = 'machadka_sms_2026_apk_update_dismissed';

const buildOf = (v: string | undefined | null) => {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(v || '');
  return m ? Number(m[3]) : 0;
};

export const AppUpdateBanner: React.FC = () => {
  const [latest, setLatest] = useState<string | null>(null);

  useEffect(() => {
    const ua = navigator.userAgent;
    const m = /MachadkaKhadiijaApp(?:\/([\d.]+))?/.exec(ua);
    if (!m || !/Android/i.test(ua)) return;
    const installed = buildOf(m[1]);
    let cancelled = false;
    fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((rel: { tag_name?: string } | null) => {
        if (cancelled || !rel?.tag_name) return;
        const newest = buildOf(rel.tag_name);
        let dismissed = '';
        try {
          dismissed = sessionStorage.getItem(DISMISS_KEY) || '';
        } catch {
          // ignore
        }
        if (newest > installed && dismissed !== rel.tag_name) setLatest(rel.tag_name);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!latest) return null;
  const version = latest.replace(/^apk-v/, '');

  return (
    <div className="fixed inset-x-3 bottom-3 z-[100] sm:left-auto sm:right-4 sm:w-[380px] rounded-xl bg-[#062F2B] text-white shadow-2xl border border-[#FCA700]/60 p-3.5 flex items-start gap-3">
      <div className="w-9 h-9 rounded-lg bg-[#FCA700] text-[#062F2B] flex items-center justify-center shrink-0">
        <Download className="w-5 h-5" />
      </div>
      <div className="flex-1 min-w-0 text-xs">
        <p className="font-bold text-sm">Nooc cusub oo app-ka ah ({version})</p>
        <p className="text-white/80 mt-0.5">Soo deji oo rakib si aad u hesho hagaajinta ugu dambeysay.</p>
        <a
          href={DOWNLOAD_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 mt-2 px-3 py-1.5 rounded-lg bg-[#FCA700] text-[#062F2B] font-bold"
        >
          <Download className="w-3.5 h-3.5" /> Soo deji APK-ga
        </a>
      </div>
      <button
        type="button"
        aria-label="Xir"
        onClick={() => {
          try {
            sessionStorage.setItem(DISMISS_KEY, latest);
          } catch {
            // ignore
          }
          setLatest(null);
        }}
        className="text-white/60 hover:text-white"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
