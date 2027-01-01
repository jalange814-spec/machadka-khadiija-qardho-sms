/** Qaab Excel ah oo jadwalka laga sameeyo: hal xaashi fasal kasta, kaddibna badhanka "Soo geli" ayaa akhrinaya. */
import * as XLSX from 'xlsx';
import type { SchoolClass, StudyShift, Subject, Teacher, TimetableConfig, TimetableSlot } from '../types';

const classTitle = (c: SchoolClass) => `${c.name}${c.section ? ` (${c.section})` : ''}`;

export function timetableSheets(args: {
  classes: SchoolClass[];
  shift: StudyShift;
  config: TimetableConfig;
  subjects: Subject[];
  teachers: Teacher[];
  slots: TimetableSlot[];
}): { name: string; rows: string[][] }[] {
  const { classes, shift, config, subjects, teachers, slots } = args;
  const sc = config.shifts[shift];
  const subj = new Map(subjects.map((s) => [s.id, s]));
  const teach = new Map(teachers.map((t) => [t.id, t.fullName]));
  const sheets = classes.map((c, i) => ({
    // magaca xaashida Excel: 31 xaraf, calaamado gaar ah ma oggola
    name: `${i + 1}. ${classTitle(c)}`.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31),
    rows: [
      [`Fasalka: ${classTitle(c)} · ${shift} · ${c.id}`],
      ['Maalin', ...Array.from({ length: sc.periods }, (_, p) => `Xiisadda ${p + 1}aad\n${sc.times[p] || ''}`)],
      ...config.days.map((d) => [
        d,
        ...Array.from({ length: sc.periods }, (_, p) => {
          const s = slots.find((x) => x.classId === c.id && x.day === d && x.period === p + 1);
          if (!s) return '';
          const who = teach.get(s.teacherId) || s.teacherName || '';
          return `${subj.get(s.subjectId)?.nameSomali || ''}${who ? ` / ${who}` : ''}`;
        }),
      ]),
    ],
  }));
  const names = [...new Set(subjects.map((s) => `${s.nameSomali}  ${s.nameArabic}`))].sort();
  sheets.push({
    name: 'Tilmaan',
    rows: [
      ['Unug kasta ku qor: Maado / Macallin   (tusaale: Xisaab / Khadar). Carabina waa la qori karaa.'],
      ['Ha beddelin magaca maalmaha, xiisadaha iyo safka koowaad ee xaashi kasta.'],
      ['Marka aad dhammayso, nidaamka ku soo geli badhanka "Soo geli jadwal".'],
      [''],
      ['Maadooyinka', 'Macallimiinta'],
      ...Array.from({ length: Math.max(names.length, teachers.length) }, (_, i) => [names[i] || '', teachers[i]?.fullName || '']),
    ],
  });
  return sheets;
}

export function downloadTimetableExcel(args: Parameters<typeof timetableSheets>[0], fileName: string) {
  const wb = XLSX.utils.book_new();
  timetableSheets(args).forEach((s) => {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    ws['!cols'] = s.name === 'Tilmaan' ? [{ wch: 40 }, { wch: 32 }] : [{ wch: 11 }, ...s.rows[1].slice(1).map(() => ({ wch: 30 }))];
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  });
  XLSX.writeFile(wb, fileName);
}

const toMin = (t: string) => {
  const m = t.match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};
const fmt = (n: number) => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

/** Bilowga + daqiiqadaha xiisadda -> ["08:10 - 08:50", ...] */
export function buildTimes(start: string, minutes: number, periods: number): string[] | null {
  const s = toMin(start);
  if (Number.isNaN(s) || !(minutes >= 10 && minutes <= 180)) return null;
  return Array.from({ length: periods }, (_, i) => `${fmt(s + i * minutes)} - ${fmt(s + (i + 1) * minutes)}`);
}
