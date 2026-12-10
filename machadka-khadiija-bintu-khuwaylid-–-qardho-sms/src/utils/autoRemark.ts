/** Faallo toos ah oo ku salaysan boqolkiiba buundada (marka aan faallo la qorin). */
export function autoRemark(score: number, max: number): string {
  const p = max > 0 ? (score / max) * 100 : 0;
  if (p >= 90) return 'Aad u fiican';
  if (p >= 75) return 'Fiican';
  if (p >= 60) return 'Wanaagsan';
  if (p >= 50) return 'Dhexdhexaad';
  return 'U baahan dadaal';
}
