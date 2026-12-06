import React, { useEffect, useState } from 'react';
import { GraduationCap, Users, CalendarCheck, Award, Wallet } from 'lucide-react';
import { useApp } from '../context/AppContext';

/** Sawirrada machadka ee gadaasha bogga login-ka (public/assets/campus), oo is-beddela. */
const CAMPUS_PHOTOS = [
  { src: '/assets/campus/00-collage.jpg', caption: 'Machadka Khadiija Bintu Khuwaylid · Qardho', pos: 'center' },
  { src: '/assets/campus/07-wiilasha-shahaado.jpg', caption: 'Ardayda iyo Shahaadooyinkooda', pos: 'center 35%' },
  { src: '/assets/campus/05-shahaadooyin.jpg', caption: 'Fasalka Qalin-jabisay', pos: 'center 55%' },
  { src: '/assets/campus/08-gabdhaha.jpg', caption: 'Ardayda Gabdhaha', pos: 'center 40%' },
  { src: '/assets/campus/04-ardayda.jpg', caption: 'Xafladda Qalin-jabinta', pos: 'center 45%' },
  { src: '/assets/campus/02-qalin-jabin.jpg', caption: 'حفل التخرج · Maalinta Qalin-jabinta', pos: 'center 30%' },
];
const INTERVAL_MS = 7000;

/** Sawirro buuxa oo si tartiib ah isu beddela, iyo madow khafiif ah si foomku u soo baxo. */
export const LoginBackground: React.FC = () => {
  const [index, setIndex] = useState(0);
  const [reduceMotion] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );

  useEffect(() => {
    if (reduceMotion) return;
    const t = window.setInterval(() => setIndex((i) => (i + 1) % CAMPUS_PHOTOS.length), INTERVAL_MS);
    return () => window.clearInterval(t);
  }, [reduceMotion]);

  useEffect(() => {
    const img = new Image();
    img.src = CAMPUS_PHOTOS[(index + 1) % CAMPUS_PHOTOS.length].src;
  }, [index]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none select-none bg-[#0B4A3F]" aria-hidden="true">
      {CAMPUS_PHOTOS.map((p, i) => (
        <img
          key={p.src}
          src={p.src}
          alt=""
          decoding="async"
          loading={i === 0 ? 'eager' : 'lazy'}
          style={{ objectPosition: p.pos }}
          className={`absolute inset-0 w-full h-full object-cover transition-[opacity,transform] ease-out ${
            i === index ? 'opacity-100 scale-105 duration-[7500ms]' : 'opacity-0 scale-100 duration-[1600ms]'
          }`}
        />
      ))}
      <div className="absolute inset-0 bg-[#031F1C]/25 dark:bg-slate-950/55" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(3,31,28,0.55)_100%)]" />
      <div className="absolute inset-y-0 right-0 w-full lg:w-[48%] bg-gradient-to-l from-[#031F1C]/70 via-[#031F1C]/35 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#031F1C]/75 to-transparent" />
      <div className="absolute left-5 bottom-4 hidden sm:flex items-center gap-2 text-[12px] font-semibold tracking-wide text-white/90 drop-shadow">
        <span className="w-6 h-[2px] bg-[#FCA700] rounded" />
        <span key={index} className="animate-[loginCap_.8s_ease-out]">{CAMPUS_PHOTOS[index].caption}</span>
      </div>
      <div className="absolute left-1/2 -translate-x-1/2 bottom-5 flex gap-1.5">
        {CAMPUS_PHOTOS.map((p, i) => (
          <span
            key={p.src}
            className={`h-1.5 rounded-full transition-all duration-500 ${i === index ? 'w-6 bg-[#FCA700]' : 'w-1.5 bg-white/55'}`}
          />
        ))}
      </div>
      <style>{`@keyframes loginCap { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }`}</style>
    </div>
  );
};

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
