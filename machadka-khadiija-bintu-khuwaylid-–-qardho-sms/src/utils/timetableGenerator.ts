import type { SchoolClass, StudyShift, Subject, TimetableConfig, TimetableSlot } from '../types';

export type Day = TimetableSlot['day'];

export const ALL_DAYS: Day[] = ['Sabti', 'Axad', 'Isniin', 'Talaado', 'Arbaco', 'Khamiis'];

export const DEFAULT_TIMETABLE_CONFIG: TimetableConfig = {
  days: ['Sabti', 'Axad', 'Isniin', 'Talaado', 'Arbaco'],
  shifts: {
    Subax: { periods: 5, times: ['07:30 - 08:15', '08:15 - 09:00', '09:00 - 09:45', '10:05 - 10:50', '10:50 - 11:35'] },
    Galab: { periods: 5, times: ['14:00 - 14:40', '14:40 - 15:20', '15:20 - 16:00', '16:15 - 16:55', '16:55 - 17:35'] },
    Habeen: { periods: 4, times: ['19:30 - 20:10', '20:10 - 20:50', '20:50 - 21:30', '21:30 - 22:10'] },
  },
  avoidSameSubjectTwicePerDay: true,
};

export const shiftOfClass = (c?: SchoolClass): StudyShift => (c?.shift || 'Subax') as StudyShift;

/** Cashar (lesson) = maado + fasal + macallin + inta jeer toddobaadkii (sida aSc "Lessons"). */
export interface Lesson {
  subjectId: string;
  classId: string;
  teacherId: string;
  count: number;
  shift: StudyShift;
}

export function buildLessons(subjects: Subject[], classes: SchoolClass[]): Lesson[] {
  const byId = new Map(classes.map((c) => [c.id, c]));
  return subjects
    .filter((s) => s.classId && byId.has(s.classId) && (s.creditHours || 0) > 0)
    .map((s) => ({
      subjectId: s.id,
      classId: s.classId,
      teacherId: s.teacherId || '',
      count: Math.min(30, Math.round(s.creditHours || 0)),
      shift: shiftOfClass(byId.get(s.classId)),
    }));
}

const rand = (seed: { v: number }) => {
  // xorshift: natiijo isku mid ah oo la celin karo hal attempt gudihiis
  seed.v ^= seed.v << 13;
  seed.v ^= seed.v >>> 17;
  seed.v ^= seed.v << 5;
  return ((seed.v >>> 0) % 100000) / 100000;
};

interface Unit {
  lesson: Lesson;
}

export interface GenerateResult {
  slots: TimetableSlot[];
  unplaced: { lesson: Lesson; missing: number }[];
}

/**
 * Samee jadwal (sida aSc "Generate new"): fasal iyo macallin midna laba meel isku mar ma joogi karo.
 * Macallinku Subax iyo Galab wuu dhigi karaa (waqtiyo kala duwan). Isla maadada hal maalin
 * hal mar ayaa la dhigaa marka ay suurtagal tahay; casharada fasalka maalmaha ayaa loo qaybiyaa.
 */
export function generateTimetable(
  lessons: Lesson[],
  classes: SchoolClass[],
  config: TimetableConfig,
  shifts: StudyShift[],
  keep: TimetableSlot[],
  attempts = 80
): GenerateResult {
  const classById = new Map(classes.map((c) => [c.id, c]));
  const target = lessons.filter((l) => shifts.includes(l.shift));
  const days = config.days;

  // Macallinka mashquulka ah ee xilliyada kale (slots la hayo) waa la ixtiraamaa
  const keepTeacher = new Set<string>();
  keep.forEach((s) => {
    const sh = shiftOfClass(classById.get(s.classId));
    if (s.teacherId) keepTeacher.add(`${s.teacherId}|${sh}|${s.day}|${s.period}`);
  });

  const teacherLoad = new Map<string, number>();
  target.forEach((l) => l.teacherId && teacherLoad.set(`${l.teacherId}|${l.shift}`, (teacherLoad.get(`${l.teacherId}|${l.shift}`) || 0) + l.count));
  const classLoad = new Map<string, number>();
  target.forEach((l) => classLoad.set(l.classId, (classLoad.get(l.classId) || 0) + l.count));

  let best: { placed: { unit: Unit; day: Day; period: number }[]; unplaced: Unit[] } | null = null;

  for (let a = 0; a < attempts; a++) {
    const seed = { v: 0x9e3779b1 ^ ((a + 1) * 2654435761) };
    const units: Unit[] = [];
    target.forEach((l) => {
      for (let i = 0; i < l.count; i++) units.push({ lesson: l });
    });
    const key = new Map<Unit, number>();
    units.forEach((u) =>
      key.set(
        u,
        (teacherLoad.get(`${u.lesson.teacherId}|${u.lesson.shift}`) || 0) * 3 +
          (classLoad.get(u.lesson.classId) || 0) * 2 +
          u.lesson.count +
          rand(seed) * (a === 0 ? 0.1 : 12)
      )
    );
    units.sort((x, y) => (key.get(y) || 0) - (key.get(x) || 0));

    const classBusy = new Map<string, Unit>();
    const teacherBusy = new Set<string>(keepTeacher);
    const subjDay = new Map<string, number>();
    const classDay = new Map<string, number>();
    const placed: { unit: Unit; day: Day; period: number }[] = [];
    const unplaced: Unit[] = [];

    const freeFor = (u: Unit, d: Day, p: number) =>
      !classBusy.has(`${u.lesson.classId}|${d}|${p}`) &&
      (!u.lesson.teacherId || !teacherBusy.has(`${u.lesson.teacherId}|${u.lesson.shift}|${d}|${p}`));

    const put = (u: Unit, d: Day, p: number) => {
      classBusy.set(`${u.lesson.classId}|${d}|${p}`, u);
      if (u.lesson.teacherId) teacherBusy.add(`${u.lesson.teacherId}|${u.lesson.shift}|${d}|${p}`);
      const sk = `${u.lesson.classId}|${u.lesson.subjectId}|${d}`;
      subjDay.set(sk, (subjDay.get(sk) || 0) + 1);
      classDay.set(`${u.lesson.classId}|${d}`, (classDay.get(`${u.lesson.classId}|${d}`) || 0) + 1);
      placed.push({ unit: u, day: d, period: p });
    };
    const lift = (u: Unit) => {
      const i = placed.findIndex((x) => x.unit === u);
      if (i < 0) return null;
      const { day: d, period: p } = placed[i];
      placed.splice(i, 1);
      classBusy.delete(`${u.lesson.classId}|${d}|${p}`);
      if (u.lesson.teacherId) teacherBusy.delete(`${u.lesson.teacherId}|${u.lesson.shift}|${d}|${p}`);
      const sk = `${u.lesson.classId}|${u.lesson.subjectId}|${d}`;
      subjDay.set(sk, (subjDay.get(sk) || 1) - 1);
      classDay.set(`${u.lesson.classId}|${d}`, (classDay.get(`${u.lesson.classId}|${d}`) || 1) - 1);
      return { day: d, period: p };
    };

    for (const u of units) {
      const periods = config.shifts[u.lesson.shift]?.periods || 0;
      let bestSlot: { d: Day; p: number; score: number } | null = null;
      for (const d of days) {
        const same = subjDay.get(`${u.lesson.classId}|${u.lesson.subjectId}|${d}`) || 0;
        const dayCount = classDay.get(`${u.lesson.classId}|${d}`) || 0;
        for (let p = 1; p <= periods; p++) {
          if (!freeFor(u, d, p)) continue;
          const score =
            (config.avoidSameSubjectTwicePerDay ? same * 50 : same * 2) +
            dayCount * 1.5 +
            p * 0.05 +
            rand(seed) * 1.2;
          if (!bestSlot || score < bestSlot.score) bestSlot = { d, p, score };
        }
      }
      if (bestSlot) {
        put(u, bestSlot.d, bestSlot.p);
        continue;
      }
      // Isku day beddel: cashar kale ka saar goob uu u guuri karo
      let repaired = false;
      for (const d of days) {
        if (repaired) break;
        for (let p = 1; p <= periods && !repaired; p++) {
          const blocker = classBusy.get(`${u.lesson.classId}|${d}|${p}`);
          const teacherFree = !u.lesson.teacherId || !teacherBusy.has(`${u.lesson.teacherId}|${u.lesson.shift}|${d}|${p}`);
          if (!blocker || !teacherFree) continue;
          const from = lift(blocker);
          if (!from) continue;
          let moved = false;
          for (const d2 of days) {
            if (moved) break;
            for (let p2 = 1; p2 <= periods; p2++) {
              if ((d2 === d && p2 === p) || !freeFor(blocker, d2, p2)) continue;
              put(blocker, d2, p2);
              moved = true;
              break;
            }
          }
          if (moved && freeFor(u, d, p)) {
            put(u, d, p);
            repaired = true;
          } else {
            if (moved) lift(blocker);
            put(blocker, from.day, from.period);
          }
        }
      }
      if (!repaired) unplaced.push(u);
    }

    if (!best || unplaced.length < best.unplaced.length) best = { placed, unplaced };
    if (unplaced.length === 0) break;
  }

  const stamp = Date.now().toString(36).toUpperCase();
  const slots: TimetableSlot[] = (best?.placed || []).map((x, i) => {
    const sh = x.unit.lesson.shift;
    const cls = classById.get(x.unit.lesson.classId);
    return {
      id: `TT-${stamp}-${i}`,
      day: x.day,
      period: x.period,
      timeRange: config.shifts[sh]?.times[x.period - 1] || '',
      classId: x.unit.lesson.classId,
      subjectId: x.unit.lesson.subjectId,
      teacherId: x.unit.lesson.teacherId,
      roomNumber: cls?.roomNumber || '',
    };
  });

  const missing = new Map<Lesson, number>();
  (best?.unplaced || []).forEach((u) => missing.set(u.lesson, (missing.get(u.lesson) || 0) + 1));
  return { slots, unplaced: [...missing.entries()].map(([lesson, n]) => ({ lesson, missing: n })) };
}
