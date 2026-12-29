/**
 * Astaanta bogga gelitaanka (login) waxaa go'aamiya cinwaanka:
 *  - maamulka.com / www.maamulka.com iyo app-ka Play Store → "Maamulka" (guud, dugsi kasta)
 *  - khadiija.maamulka.com iyo cinwaannada kale → astaanta machadka
 * Marka la galo, magaca iyo astaanta dugsiga isticmaalaha (Settings) ayaa muuqda.
 */
export const PLATFORM_NAME = 'Maamulka';
export const PLATFORM_ICON = '/icons/maamulka-512.png';

const GENERIC_HOSTS = new Set(['maamulka.com', 'www.maamulka.com']);

export const isPlatformHost = (hostname = typeof window === 'undefined' ? '' : window.location.hostname): boolean =>
  GENERIC_HOSTS.has(hostname.toLowerCase());

/** "Machadka X – Qardho" → { name: "Machadka X", place: "Qardho" } */
export function splitInstitutionName(full: string | undefined): { name: string; place: string } {
  const parts = String(full || '').split(/\s+[–—-]\s+/);
  return { name: parts[0] || PLATFORM_NAME, place: parts.slice(1).join(' – ') };
}
