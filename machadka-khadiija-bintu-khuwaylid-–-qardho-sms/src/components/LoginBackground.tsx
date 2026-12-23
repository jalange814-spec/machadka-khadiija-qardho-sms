import React from 'react';
import { GraduationCap, Users, CalendarCheck, Award, Wallet } from 'lucide-react';
import { useApp } from '../context/AppContext';

/** Hal sawir oo keliya: xarunta machadka (sawir sare), oo si tartiib ah u soo dhowaanaya. */
const CAMPUS_PHOTO = '/assets/campus/01-machadka.jpg';

export const LoginBackground: React.FC = () => (
  <div className="absolute inset-0 overflow-hidden pointer-events-none select-none bg-[#062F2B]" aria-hidden="true">
    <img
      src={CAMPUS_PHOTO}
      alt=""
      decoding="async"
      loading="eager"
      className="login-kenburns absolute inset-0 w-full h-full object-cover object-center"
    />
    <div className="absolute inset-0 bg-gradient-to-b from-[#031F1C]/70 via-[#031F1C]/35 to-[#031F1C]/85 lg:bg-gradient-to-r lg:from-[#031F1C]/80 lg:via-[#031F1C]/40 lg:to-[#031F1C]/75" />
    <div className="absolute -left-24 -top-24 w-[420px] h-[420px] rounded-full bg-[#005A51]/40 blur-3xl" />
    <div className="absolute -right-24 bottom-0 w-[380px] h-[380px] rounded-full bg-[#FCA700]/15 blur-3xl" />
    <style>{`
      @keyframes loginKenburns { from { transform: scale(1.04); } to { transform: scale(1.14) translate(-1.5%, -1%); } }
      .login-kenburns { animation: loginKenburns 28s ease-in-out infinite alternate; }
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
      <p className="text-[12px] font-bold tracking-[0.28em] uppercase text-[#FBB72C] mb-4">Maamulka · Nidaamka Maamulka Dugsiga</p>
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
