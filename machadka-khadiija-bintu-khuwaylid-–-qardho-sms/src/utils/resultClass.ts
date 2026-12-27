import type { SchoolClass, Subject } from '../types';
import { getSubjectsForClass } from './classSubjects.ts';

/**
 * Fasalkii ardaygu imtixaanka ku galay. Marka sanadku xirmo oo ardayga la dalacsiiyo, `student.classId`
 * waa fasalka CUSUB, laakiin buundooyinkii hore waxay ku xiran yihiin maadooyinka fasalkii HORE.
 * Sidaas darteed natiijada waxaa lagu xisaabiyaa fasalka maadooyinka buundooyinka.
 */
export interface ResultMark {
  examId: string;
  studentId: string;
  subjectId: string;
}

export function makeSittingClass(subjects: Subject[], classes: SchoolClass[]) {
  const subjClass = new Map(subjects.map((s) => [s.id, s.classId] as const));
  const idsCache = new Map<string, Set<string>>();
  const idsFor = (classId: string) => {
    let ids = idsCache.get(classId);
    if (!ids) {
      ids = new Set(getSubjectsForClass(subjects, classes, classId, { includeUnassigned: false }).map((s) => s.id));
      idsCache.set(classId, ids);
    }
    return ids;
  };
  return (marks: { subjectId: string }[], currentClassId: string): string => {
    if (marks.length === 0) return currentClassId;
    const own = idsFor(currentClassId);
    if (marks.some((m) => own.has(m.subjectId))) return currentClassId;
    const count = new Map<string, number>();
    marks.forEach((m) => {
      const c = subjClass.get(m.subjectId);
      if (c) count.set(c, (count.get(c) || 0) + 1);
    });
    let best = '';
    let n = 0;
    count.forEach((v, c) => {
      if (v > n) {
        best = c;
        n = v;
      }
    });
    return best || currentClassId;
  };
}

/**
 * Ardayda fasal ee imtixaan(no) gaar ah: kuwii fasalkaas imtixaanka ku galay (xitaa haddii ay hadda fasal kale
 * joogaan) iyo — haddii `onlyWithMarks` uusan ahayn — ardayda hadda fasalka joogta ee aan weli buundo lahayn.
 */
export function studentsForResults<S extends { id: string; classId: string }>(opts: {
  students: S[];
  marks: ResultMark[];
  subjects: Subject[];
  classes: SchoolClass[];
  classId: string;
  examIds: string[];
  onlyWithMarks?: boolean;
}): S[] {
  const { students, marks, subjects, classes, classId, examIds, onlyWithMarks } = opts;
  const ids = new Set(examIds);
  const by = new Map<string, ResultMark[]>();
  marks.forEach((m) => {
    if (!ids.has(m.examId)) return;
    const cur = by.get(m.studentId);
    if (cur) cur.push(m);
    else by.set(m.studentId, [m]);
  });
  const sitting = makeSittingClass(subjects, classes);
  return students.filter((s) => {
    const ms = by.get(s.id);
    if (!ms) return !onlyWithMarks && s.classId === classId;
    return sitting(ms, s.classId) === classId;
  });
}
