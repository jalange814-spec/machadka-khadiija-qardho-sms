import type { SchoolSettings } from '../types.ts';

/**
 * Qoraallada magaca dugsiga ee warqadaha la daabaco (ID, kaarka imtixaanka, rasiidka, CSV ...).
 *
 *  - Machadka Khadiija: qoraalladii rasmiga ahaa ee warqadihiisa sidooda ayay u sii jiraan.
 *  - Dugsi kasta oo kale: waxaa laga soo qaataa Qaabeynta (Settings) dugsiga.
 */
export interface SchoolBrand {
  /** "Machadka" ama "Dugsiga": ereyga guud ee lagu tilmaamo */
  kind: 'Machadka' | 'Dugsiga';
  name: string;
  /** Magaca + magaalada, xarfo waaweyn */
  upper: string;
  upperShort: string;
  arabic: string;
  /** Cinwaan gaaban oo daabacaadda lagu qoro */
  place: string;
  placeUpper: string;
  /** Magaca faylasha la soo dejisto */
  slug: string;
  /** Magaca database-ka ee dhoofinta MySQL */
  sqlName: string;
  addressExamples: [string, string, string];
  defaultAddress: string;
  /** Xarfaha hore, haddii astaan la waayo */
  initials: string;
  isKhadiija: boolean;
}

const KHADIIJA: SchoolBrand = {
  kind: 'Machadka',
  name: 'Machadka Khadiija Bintu Khuwaylid',
  upper: 'MACHADKA KHADIIJA BINTU KHUWAYLID – QARDHO',
  upperShort: 'MACHADKA KHADIIJA BINTU KHUWAYLID',
  arabic: 'معهد خديجة بنت خويلد – قرطو',
  place: 'Qardho, Karkaar, Puntland',
  placeUpper: 'QARDHO, KARKAAR, PUNTLAND – SOMALIA',
  slug: 'machadka_khadiija',
  sqlName: 'machadka_school_db',
  addressExamples: ['Xaafadda Daawad, Qardho', 'Xaafadda Xorgoble, Qardho', 'Xaafadda Kubo, Qardho'],
  defaultAddress: 'Qardho, Karkaar',
  initials: 'MK',
  isKhadiija: true,
};

const slugify = (s: string) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'dugsiga';

export function schoolBrand(settings: Partial<SchoolSettings> | null | undefined): SchoolBrand {
  const name = String(settings?.institutionName || '').trim();
  if (/khadii?ja\s+bin/i.test(name)) return KHADIIJA;
  const shown = name || 'Maamulka';
  const place = String(settings?.location || '').trim();
  return {
    kind: /machad/i.test(name) ? 'Machadka' : 'Dugsiga',
    name: shown,
    upper: shown.toUpperCase(),
    upperShort: shown.toUpperCase(),
    arabic: String(settings?.arabicName || '').trim(),
    place,
    placeUpper: place.toUpperCase(),
    slug: slugify(shown),
    sqlName: 'maamulka_school_db',
    addressExamples: ['Xaafadda 1aad, Magaalada', 'Xaafadda 2aad, Magaalada', 'Xaafadda 3aad, Magaalada'],
    defaultAddress: '',
    initials:
      shown
        .split(/\s+/)
        .filter((w) => /^\p{L}/u.test(w))
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join('') || 'M',
    isKhadiija: false,
  };
}
