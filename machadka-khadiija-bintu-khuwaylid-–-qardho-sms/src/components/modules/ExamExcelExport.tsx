import * as XLSX from 'xlsx';
import { getSubjectsForClass } from '../../utils/classSubjects';
import { Examination, ExamMark, SchoolClass, SchoolSettings, Student, Subject } from '../../types';

/**
 * Ka dhoofi natiijooyinka hal fasal (Excel .xlsx), Carabi oo keliya:
 * maado kasta hal tiir. Haddii imtixaanno badan la doorto (Bille + Kalka dambe),
 * tiirka maadadu waa isugeynta labada.
 */

interface Args {
  classId: string;
  examIds: string[];
  classes: SchoolClass[];
  subjects: Subject[];
  students: Student[];
  exams: Examination[];
  marks: ExamMark[];
  settings?: Partial<SchoolSettings>;
}

const SHIFT_AR: Record<string, string> = { Subax: 'الصباحي', Galab: 'المسائي', Habeen: 'الليلي' };

export function exportClassResultsExcel({ classId, examIds, classes, subjects, students, exams, marks, settings }: Args): number {
  const cls = classes.find((c) => c.id === classId);
  const subs = getSubjectsForClass(subjects, classes, classId, { includeUnassigned: false });
  const studs = students.filter((s) => s.classId === classId && s.status === 'Active');
  const ids = new Set(examIds);
  const chosen = exams.filter((e) => ids.has(e.id));

  const header = [
    'الرقم',
    'رقم الطالب',
    'اسم الطالب',
    ...subs.map((s) => s.nameArabic || s.nameSomali),
    'المجموع',
    'الدرجة الكاملة',
    'النسبة %',
  ];

  const rows = studs
    .map((st) => {
      let tot = 0;
      let max = 0;
      const cells = subs.map((sb) => {
        const ms = marks.filter((m) => m.studentId === st.id && m.subjectId === sb.id && ids.has(m.examId));
        if (ms.length === 0) return '' as string | number;
        const got = ms.reduce((a, m) => a + (Number(m.marksObtained) || 0), 0);
        tot += got;
        max += ms.reduce((a, m) => a + (Number(m.maxMarks) || chosen.find((e) => e.id === m.examId)?.maxMarks || 0), 0);
        return got;
      });
      return { st, cells, tot, max };
    })
    .sort((a, b) => b.tot - a.tot || a.st.fullName.localeCompare(b.st.fullName));

  const body = rows.map((r, i) => [
    i + 1,
    r.st.id,
    r.st.arabicName || r.st.fullName,
    ...r.cells,
    r.max ? r.tot : '',
    r.max || '',
    r.max ? Math.round((r.tot / r.max) * 1000) / 10 : '',
  ]);

  const title = [
    [settings?.arabicName || 'معهد خديجة بنت خويلد – قرطو'],
    [`نتائج ${cls?.name || ''} ${SHIFT_AR[cls?.shift || 'Subax'] || ''} — ${chosen.map((e) => e.title).join(' + ')}`],
    [],
  ];

  const ws = XLSX.utils.aoa_to_sheet([...title, header, ...body]);
  ws['!cols'] = header.map((_, i) => ({ wch: i === 2 ? 30 : i === 1 ? 14 : 12 }));
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: header.length - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: header.length - 1 } },
  ];

  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  const sheet = `${cls?.name || 'النتائج'} ${SHIFT_AR[cls?.shift || 'Subax'] || ''}`.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31);
  XLSX.utils.book_append_sheet(wb, ws, sheet || 'النتائج');
  const fname = `نتائج-${cls?.name || classId}-${SHIFT_AR[cls?.shift || 'Subax'] || ''}`.replace(/[\\/:*?"<>|()]/g, '').replace(/\s+/g, '-');
  XLSX.writeFile(wb, `${fname}.xlsx`);
  return studs.length;
}
