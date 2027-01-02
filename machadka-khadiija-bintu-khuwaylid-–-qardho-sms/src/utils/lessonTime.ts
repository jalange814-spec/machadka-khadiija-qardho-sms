/** Waqtiyada casharka: kaydku waa 24 saac ("15:30 - 16:10"), muuqaalkuna waa 12 saac ("3:30 – 4:10"). */
const parts = (range: string) => (range || '').split('-').map((x) => x.trim().match(/^(\d{1,2}):(\d{2})$/));

export function time12(range: string): string {
  const [a, b] = parts(range);
  if (!a || !b) return range || '';
  const f = (m: RegExpMatchArray) => `${((Number(m[1]) + 11) % 12) + 1}:${m[2]}`;
  return `${f(a)} – ${f(b)}`;
}

export function lessonState(range: string, nowMin: number): 'done' | 'now' | 'next' | 'unknown' {
  const [a, b] = parts(range);
  if (!a || !b) return 'unknown';
  const min = (m: RegExpMatchArray) => Number(m[1]) * 60 + Number(m[2]);
  return nowMin >= min(b) ? 'done' : nowMin >= min(a) ? 'now' : 'next';
}
