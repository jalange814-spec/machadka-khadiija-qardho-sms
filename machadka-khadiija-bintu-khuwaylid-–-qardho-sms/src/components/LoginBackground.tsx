import React, { useEffect, useState } from 'react';

/** Sawirrada machadka ee ka muuqda gadaasha bogga login-ka (public/assets/campus). */
const CAMPUS_PHOTOS = [
  { src: '/assets/campus/01-machadka.jpg', caption: 'Dhismaha Machadka · Qardho', pos: 'center 60%' },
  { src: '/assets/campus/02-qalin-jabin.jpg', caption: 'Xafladda Qalin-jabinta', pos: 'center 30%' },
  { src: '/assets/campus/03-barxadda.jpg', caption: 'Barxadda Machadka', pos: 'center 30%' },
  { src: '/assets/campus/04-ardayda.jpg', caption: 'Ardayda Qalin-jabisay', pos: 'center 25%' },
  { src: '/assets/campus/05-shahaadooyin.jpg', caption: 'Shahaadooyinka Ardayda', pos: 'center 40%' },
  { src: '/assets/campus/06-saf.jpg', caption: 'Maalinta Qalin-jabinta', pos: 'center 35%' },
];

const INTERVAL_MS = 7000;

export const LoginBackground: React.FC = () => {
  const [index, setIndex] = useState(0);
  const [reduceMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );

  useEffect(() => {
    if (reduceMotion) return;
    const t = window.setInterval(() => setIndex((i) => (i + 1) % CAMPUS_PHOTOS.length), INTERVAL_MS);
    return () => window.clearInterval(t);
  }, [reduceMotion]);

  // Sawirka xiga hore u soo deji si isbeddelku u noqdo mid jilicsan
  useEffect(() => {
    const next = CAMPUS_PHOTOS[(index + 1) % CAMPUS_PHOTOS.length];
    const img = new Image();
    img.src = next.src;
  }, [index]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
      {CAMPUS_PHOTOS.map((p, i) => (
        <img
          key={p.src}
          src={p.src}
          alt=""
          loading={i === 0 ? 'eager' : 'lazy'}
          decoding="async"
          style={{ objectPosition: p.pos }}
          className={`absolute inset-0 w-full h-full object-cover transition-[opacity,transform] ease-out ${
            i === index ? 'opacity-100 scale-105 duration-[7000ms]' : 'opacity-0 scale-100 duration-[1500ms]'
          }`}
        />
      ))}
      {/* Midabka machadka: cagaar-madow si foomka iyo qoraalku u muuqdaan */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#062F2B]/90 via-[#00463F]/80 to-[#062F2B]/70 dark:from-slate-950/95 dark:via-[#062F2B]/90 dark:to-slate-950/85" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#062F2B]/80 to-transparent" />
      <div className="absolute left-5 bottom-4 hidden sm:flex items-center gap-2 text-[11px] font-semibold tracking-wide text-white/80">
        <span className="w-6 h-[2px] bg-[#FCA700] rounded" />
        <span>{CAMPUS_PHOTOS[index].caption}</span>
      </div>
      <div className="absolute right-5 bottom-5 hidden sm:flex gap-1.5">
        {CAMPUS_PHOTOS.map((p, i) => (
          <span
            key={p.src}
            className={`h-1.5 rounded-full transition-all duration-500 ${i === index ? 'w-6 bg-[#FCA700]' : 'w-1.5 bg-white/50'}`}
          />
        ))}
      </div>
    </div>
  );
};
