import type { SchoolClass, Subject } from '../types';

const levelKey = (name: string | undefined) => (name || '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Maadooyinka fasal: kuwa si toos ah loogu xiray fasalka. Haddii aysan jirin,
 * waxaa la qaataa maadooyinka fasallada heerka isku magaca ah (qaybaha A/B iyo
 * xilliyada Subax/Galab/Habeen), iyadoo aan maado laba jeer la soo celin.
 */
export function getSubjectsForClass(
  subjects: Subject[],
  classes: SchoolClass[],
  classId: string,
  opts: { includeUnassigned?: boolean } = {}
): Subject[] {
  const { includeUnassigned = true } = opts;
  const unassigned = includeUnassigned ? subjects.filter((s) => !s.classId) : [];
  const direct = subjects.filter((s) => s.classId === classId);
  if (direct.length > 0) return [...direct, ...unassigned];

  const cls = classes.find((c) => c.id === classId);
  const key = levelKey(cls?.name);
  if (!key) return unassigned;
  const siblingIds = new Set(classes.filter((c) => c.id !== classId && levelKey(c.name) === key).map((c) => c.id));
  if (siblingIds.size === 0) return unassigned;

  // Fasalka walaalka ah ee ugu maadooyinka badan ayaa tusaale loo qaataa, si aan
  // maadooyinka loo soo celin; kadib waxaa lagu daraa kuwa magac cusub leh.
  const byClass = new Map<string, Subject[]>();
  subjects.forEach((s) => {
    if (s.classId && siblingIds.has(s.classId)) byClass.set(s.classId, [...(byClass.get(s.classId) || []), s]);
  });
  const groups = [...byClass.values()].sort((a, b) => b.length - a.length);
  const seen = new Set<string>();
  const result: Subject[] = [];
  groups.forEach((g) =>
    g.forEach((s) => {
      const k = levelKey(s.nameSomali) || levelKey(s.nameArabic) || s.code;
      if (seen.has(k)) return;
      seen.add(k);
      result.push(s);
    })
  );
  return [...result, ...unassigned];
}
