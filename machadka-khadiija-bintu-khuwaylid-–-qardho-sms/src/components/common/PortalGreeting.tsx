/**
 * Salaanta iyo erayada dhiirigelinta ee Bogga Ardayga.
 * Erayadu waxay is-beddelaan subaxda, galabta iyo habeenka, maalin kastana mid kale ayaa soo baxa.
 */
import React, { useEffect, useRef, useState } from 'react';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export type DayPart = 'subax' | 'galab' | 'habeen';

export const dayPartOf = (d: Date): DayPart => {
  const h = d.getHours();
  if (h >= 4 && h < 12) return 'subax';
  if (h >= 12 && h < 18) return 'galab';
  return 'habeen';
};

export const GREETING: Record<DayPart, string> = {
  subax: 'Subax wanaagsan',
  galab: 'Galab wanaagsan',
  habeen: 'Habeen wanaagsan',
};

const MOTIVATION: Record<DayPart, string[]> = {
  subax: [
    'Subaxdan waa fursad cusub. Maanta wax cusub baro!',
    'Maalintaada ku bilow Bismillaah; dadaalkaagu marna ma khasaaro.',
    'Kac oo cilmi raadi. Subaxda hore barako ayay leedahay.',
    'Hal cashar maanta waa hal tallaabo oo hamigaaga kuu dhowaysa.',
    'Ardayga guulaysta waa kan aan quusan. Maanta adigaa iska leh!',
    'Fasalka si diyaarsan u gal: buuggaaga, qalinkaaga iyo niyad wanaagsan.',
    'Wax yar oo joogto ah ayaa ka wanaagsan wax badan oo go’a.',
  ],
  galab: [
    'Galabtan sii wad dadaalka. Guushu waa maalmo yaryar oo la isku daray.',
    'Haddii aad daal dareento, xasuuso sababta aad wax u baranayso.',
    'Akhri hal bog oo dheeri ah; mustaqbalkaagu wuu kuugu mahadnaqi doonaa.',
    'Su’aal weydii macallinkaaga. Su’aashu waa furaha cilmiga.',
    'Casharka maanta ku celi hadda inta uu madaxaaga ku cusub yahay.',
    'Ha is barbar dhigin cid kale. Ka horumar sidii aad shalay ahayd.',
    'Waqtigaaga ilaali; saacad kasta oo la akhriyo waa maalgelin.',
  ],
  habeen: [
    'Dib u eeg waxa aad maanta baratay, kadibna si fiican u naso.',
    'Habeenkan berrito u diyaargarow: qorshe yar, natiijo weyn.',
    'Ilaahay uga mahadnaq waxa aad maanta baratay. Berri guul kale ayaa ku sugaysa.',
    'Hurdo wanaagsan waa qayb ka mid ah waxbarasho wanaagsan.',
    'Ku celi hal xasuusin oo kaliya ka hor intaadan seexan.',
    'Maanta wax walba haddaanay u qummanayn, berri ayaa fursad cusub ah.',
  ],
};

/** Maalintii iyo qaybta maalinta ayaa go’aamisa erayga, si uusan u is-beddelin marka bogga la cusboonaysiiyo. */
export const motivationFor = (d: Date, part: DayPart, seed = 0) => {
  const start = new Date(d.getFullYear(), 0, 0);
  const day = Math.floor((d.getTime() - start.getTime()) / 86_400_000);
  const list = MOTIVATION[part];
  return list[(day + seed) % list.length];
};

export const hijriLabel = (d: Date) => {
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).formatToParts(d);
    const g = (t: string) => parts.find((x) => x.type === t)?.value || '';
    return g('day') ? `${g('day')} ${g('month')} ${g('year')} H` : '';
  } catch {
    return '';
  }
};

/** Tirada 0 ka bilaabata oo kor u kacda. */
export const CountUp: React.FC<{ value: number; format?: (n: number) => string; duration?: number }> = ({
  value,
  format = (n) => String(Math.round(n)),
  duration = 900,
}) => {
  const [v, setV] = useState(() => (prefersReducedMotion() ? value : 0));
  const from = useRef(prefersReducedMotion() ? value : 0);
  useEffect(() => {
    if (prefersReducedMotion()) {
      setV(value);
      from.current = value;
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / duration);
      setV(a + (value - a) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      from.current = value;
    };
  }, [value, duration]);
  return <>{format(v)}</>;
};

/** Saacadda bogga: daqiiqad kasta way cusboonaataa si salaantu u beddelanto marka subaxdu galab noqoto. */
export const useNow = (ms = 60_000) => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
};
