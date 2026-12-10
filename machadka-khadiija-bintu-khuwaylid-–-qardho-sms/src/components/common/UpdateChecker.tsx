import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

/**
 * Marka nooc cusub oo nidaamka ah la daabaco (Vercel), tani way ogaataa oo waxay soo bandhigtaa
 * badhan "Cusboonaysii". App-ka taleefanka (APK / Home Screen) si toos ah ayuu isu cusboonaysiiyaa
 * marka dib loo furo.
 */
const currentBundle = () =>
  [...document.querySelectorAll('script[src]')]
    .map((s) => (s as HTMLScriptElement).src.match(/\/assets\/(index-[^/]+\.js)/)?.[1])
    .find(Boolean) || '';

const isInstalledApp = () => {
  try {
    if (/MachadkaKhadiijaApp/i.test(navigator.userAgent)) return true;
    return window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  } catch {
    return false;
  }
};

export const UpdateChecker: React.FC = () => {
  const [hasUpdate, setHasUpdate] = useState(false);

  useEffect(() => {
    const mine = currentBundle();
    if (!mine) return; // dev mode
    let stopped = false;
    const check = async (autoReload: boolean) => {
      try {
        const html = await (await fetch(`/?_v=${Date.now()}`, { cache: 'no-store' })).text();
        const live = html.match(/\/assets\/(index-[^"']+\.js)/)?.[1];
        if (!stopped && live && live !== mine) {
          let tried = '';
          try {
            tried = sessionStorage.getItem('machadka_sms_2026_reload_for') || '';
          } catch {
            // ignore
          }
          if (autoReload && isInstalledApp() && tried !== live) {
            try {
              sessionStorage.setItem('machadka_sms_2026_reload_for', live);
            } catch {
              // ignore
            }
            window.location.reload();
          }
          else setHasUpdate(true);
        }
      } catch {
        // offline: ka bood
      }
    };
    const onVisible = () => document.visibilityState === 'visible' && check(true);
    const t = window.setInterval(() => check(false), 5 * 60_000);
    const first = window.setTimeout(() => check(true), 4000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearInterval(t);
      window.clearTimeout(first);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (!hasUpdate) return null;
  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[110] flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#062F2B] text-white shadow-2xl border border-[#FCA700]/60 text-xs">
      <span className="font-semibold">Nooc cusub oo nidaamka ah ayaa diyaar ah.</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FCA700] text-[#062F2B] font-bold"
      >
        <RefreshCw className="w-3.5 h-3.5" /> Cusboonaysii
      </button>
    </div>
  );
};
