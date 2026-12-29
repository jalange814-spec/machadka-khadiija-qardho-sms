import React from 'react';
import { GraduationCap } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isPlatformHost, PLATFORM_ICON } from '../utils/siteBrand';

/** Hal sawir oo keliya: xarunta machadka (sawir sare), oo si tartiib ah u soo dhowaanaya. */
const CAMPUS_PHOTO = '/assets/campus/01-machadka.jpg';

/** Bogga guud ee Maamulka: midab iyo qaabab, sawir dugsi gaar ah ma leh. */
const PlatformBackground: React.FC = () => (
  <div
    className="absolute inset-0 overflow-hidden pointer-events-none select-none"
    style={{ background: 'linear-gradient(135deg, #0A8A7A 0%, #005A51 45%, #00332E 100%)' }}
    aria-hidden="true"
  >
    <svg className="absolute inset-0 w-full h-full opacity-[0.10]">
      <defs>
        <pattern id="mk-grid" width="72" height="72" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect x="8" y="8" width="56" height="56" rx="14" fill="none" stroke="#fff" strokeWidth="1.5" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#mk-grid)" />
    </svg>
    <div className="absolute -left-32 -top-32 w-[520px] h-[520px] rounded-full bg-white/10 blur-3xl" />
    <div className="absolute -right-24 -bottom-24 w-[460px] h-[460px] rounded-full bg-[#FCA700]/25 blur-3xl" />
  </div>
);

export const LoginBackground: React.FC = () => (isPlatformHost() ? <PlatformBackground /> : <InstituteBackground />);

const InstituteBackground: React.FC = () => (
  <div className="absolute inset-0 overflow-hidden pointer-events-none select-none bg-[#062F2B]" aria-hidden="true">
    <img
      src={CAMPUS_PHOTO}
      alt=""
      decoding="async"
      loading="eager"
      className="login-kenburns absolute inset-0 w-full h-full object-cover object-center"
    />
    <div className="absolute inset-0 bg-gradient-to-b from-[#031F1C]/70 via-[#031F1C]/35 to-[#031F1C]/85 lg:bg-gradient-to-r lg:from-[#031F1C]/75 lg:via-[#031F1C]/20 lg:to-[#031F1C]/60" />
    <div className="absolute -left-24 -top-24 w-[420px] h-[420px] rounded-full bg-[#005A51]/40 blur-3xl" />
    <div className="absolute -right-24 bottom-0 w-[380px] h-[380px] rounded-full bg-[#FCA700]/15 blur-3xl" />
    <style>{`
      @keyframes loginKenburns { from { transform: scale(1.04); } to { transform: scale(1.14) translate(-1.5%, -1%); } }
      .login-kenburns { animation: loginKenburns 28s ease-in-out infinite alternate; }
      @media (prefers-reduced-motion: reduce) { .login-kenburns { animation: none; } }
    `}</style>
  </div>
);

/** Qoraalka weyn ee bidixda (desktop-ka oo kaliya). */
export const LoginHero: React.FC = () => {
  const { settings } = useApp();
  if (isPlatformHost()) {
    return (
      <div className="hidden lg:flex flex-col justify-center max-w-[560px] text-white">
        <img src={PLATFORM_ICON} alt="Maamulka" className="w-24 h-24 rounded-[26px] shadow-[0_18px_44px_-10px_rgba(0,0,0,0.55)] mb-8" />
        <p className="text-[12px] font-bold tracking-[0.28em] uppercase text-[#FFC94A] mb-4">Nidaamka Maamulka Dugsiyada</p>
        <h1 className="text-[52px] xl:text-[60px] font-extrabold leading-[1.05]">Maamulka</h1>
        <p className="mt-4 text-[20px] font-medium text-white/90 leading-relaxed">
          Ardayda, natiijooyinka, xaadirinta iyo lacagaha dugsigaaga, <span className="text-[#FFC94A] font-bold">hal meel</span>.
        </p>
      </div>
    );
  }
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
    </div>
  );
};
