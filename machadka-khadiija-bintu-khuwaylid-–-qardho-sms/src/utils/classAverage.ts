/**
 * Celceliska fasalka: wadarta buundooyinka waxaa loo qaybiyaa TIRADA MAADOOYINKA FASALKA oo dhan,
 * ma aha maadooyinka buundada loo geliyay oo keliya. Maado aan buundo lahayn waxay xisaabta ku
 * gashaa 0. Maadooyinka aan fasalka ka mid ahayn (buundooyin hore) lama tiriyo.
 */
export interface MarkLike {
  subjectId: string;
  marksObtained: number;
  maxMarks: number;
}

export function classResult<T extends MarkLike>(marks: T[], classSubjectIds: string[], fallbackPerSubject = 100) {
  const ids = new Set(classSubjectIds);
  const rows = ids.size ? marks.filter((m) => ids.has(m.subjectId)) : marks;
  const entered = new Set(rows.map((m) => m.subjectId));
  const got = rows.reduce((s, m) => s + (Number(m.marksObtained) || 0), 0);
  const sumMax = rows.reduce((s, m) => s + (Number(m.maxMarks) || 0), 0);
  const per = entered.size ? sumMax / entered.size : fallbackPerSubject;
  const max = Math.round((sumMax + Math.max(0, ids.size - entered.size) * per) * 10) / 10;
  return { rows, got: Math.round(got * 10) / 10, max, pct: max > 0 ? (got / max) * 100 : 0, subjectCount: Math.max(ids.size, entered.size) };
}
