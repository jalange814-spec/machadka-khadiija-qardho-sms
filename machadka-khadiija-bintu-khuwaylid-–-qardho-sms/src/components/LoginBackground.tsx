import React from 'react';
import { GraduationCap, Users, CalendarCheck, Award, Wallet } from 'lucide-react';
import { useApp } from '../context/AppContext';

/** Sawirka machadka ee gadaasha bogga login-ka (public/assets/campus). */
const CAMPUS_PHOTO = '/assets/campus/01-machadka.jpg';

/** Hal sawir oo buuxa, si tartiib ah u dhaqaaqa, iyo midabka machadka oo khafiif ah. */
export const LoginBackground: React.FC = () => (
  <div className="absolute inset-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
    <img
      src={CAMPUS_PHOTO}
      alt=""
      decoding="async"
      className="login-kenburns absolute inset-0 w-full h-full object-cover object-[center_60%]"
    />
    {/* Bidix: madow-cagaar si qoraalka hero-ga u muuqdo; midig: sawirku waa ifaya */}
    <div className="absolute inset-0 bg-gradient-to-r from-[#031F1C]/90 via-[#062F2B]/55 to-[#062F2B]/20 dark:from-slate-950/95 dark:via-slate-950/70 dark:to-slate-950/40" />
    <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#031F1C]/85 via-[#031F1C]/30 to-transparent" />
    <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#031F1C]/50 to-transparent" />
    <style>{`
      @keyframes loginKenBurns { from { transform: scale(1.02) translate3d(0,0,0); } to { transform: scale(1.12) translate3d(-1.5%, -1%, 0); } }
      .login-kenburns { animation: loginKenBurns 28s ease-in-out infinite alternate; will-change: transform; }
      @media (prefers-reduced-motion: reduce) { .login-kenburns { animation: none; } }
    `}</style>
  </div>
);

const FEATURES = [
  { icon: Users, label: 'Ardayda' },
  { icon: CalendarCheck, label: 'Xaadirinta' },
  { icon: Award, label: 'Imtixaanada' },
  { icon: Wallet, label: 'Maaliyadda' },
];

/** Qoraalka weyn ee bidixda (desktop-ka oo kaliya). */
export const LoginHero: React.FC = () => {
  const { settings } = useApp();
  return (
    <div className="hidden lg:flex flex-col justify-center max-w-[560px] text-white">
      <div className="w-24 h-24 rounded-full bg-white shadow-[0_12px_40px_-8px_rgba(0,0,0,0.6)] ring-4 ring-[#FCA700] flex items-center justify-center overflow-hidden mb-8">
        {settings.logoUrl ? (
          <img src={settings.logoUrl} alt="Astaanta machadka" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
        ) : (
          <GraduationCap className="w-12 h-12 text-[#005A51]" />
        )}
      </div>
      <p className="text-[12px] font-bold tracking-[0.28em] uppercase text-[#FBB72C] mb-4">Nidaamka Maamulka Dugsiga</p>
      <h1 className="text-[44px] xl:text-[52px] font-extrabold leading-[1.08] drop-shadow-[0_4px_18px_rgba(0,0,0,0.45)]">
        Machadka Khadiija
        <br />
        <span className="text-[#FCA700]">Bintu Khuwaylid</span>
      </h1>
      <p dir="rtl" lang="ar" className="mt-4 text-[20px] font-semibold text-white/90 leading-relaxed">
        معهد خديجة بنت خويلد لعلوم الشرعية واللغة العربية – قرطو
      </p>
      <p className="mt-5 text-[16px] leading-relaxed text-white/80 max-w-[480px]">
        Ardayda, xaadirinta, imtixaanada iyo maaliyadda machadka oo hal meel ku jira, si ammaan ah oo casri ah.
      </p>
      <div className="mt-8 flex flex-wrap gap-2.5">
        {FEATURES.map(({ icon: Icon, label }) => (
          <span
            key={label}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/10 border border-white/20 backdrop-blur-md text-[13px] font-semibold"
          >
            <Icon className="w-4 h-4 text-[#FCA700]" />
            {label}
          </span>
        ))}
      </div>
    </div>
  );
};
