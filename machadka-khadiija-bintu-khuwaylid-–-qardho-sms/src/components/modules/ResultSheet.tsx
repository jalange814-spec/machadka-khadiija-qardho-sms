import { schoolBrand } from '../../utils/schoolBrand';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { classResult } from '../../utils/classAverage';
import { autoRemark } from '../../utils/autoRemark';
import { downloadCSV } from '../../utils/exportCsv';
import { Download, Printer } from 'lucide-react';

/**
 * Natiijada ardayga oo qaabka "Warqadda Natiijada" ah: Maadada · Max Marks · Buundada · Heerka · Faallo + Isugeyn.
 * Waxaa isticmaala Natiijooyinkii Hore, Kaydka Sanadaha iyo daabacaadda.
 */

export interface SheetSource {
  exams: { id: string; title: string }[];
  subjects: {
    id: string;
    nameSomali?: string;
    nameArabic?: string;
    marks: ({ got: number; max: number; remarks?: string } | null)[];
  }[];
}
interface SheetRow {
  id: string;
  nameSomali: string;
  nameArabic: string;
  got: number | null;
  max: number | null;
  grade: string;
  remark: string;
}
export interface ResultSheetData {
  studentId: string;
  fullName: string;
  className: string;
  year: string;
  examTitle: string;
  rows: SheetRow[];
  got: number;
  max: number;
  pct: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const gradeOf = (p: number) =>
  p >= 95 ? 'A+' : p >= 85 ? 'A' : p >= 75 ? 'B+' : p >= 65 ? 'B' : p >= 55 ? 'C+' : p >= 50 ? 'C' : p >= 40 ? 'D' : 'F';

/** examId = '' → imtixaannada oo dhan oo isku dar ah (tusaale bille 20 + kal-ka dambe 80 = 100). */
export function sheetRows(src: SheetSource, examId = ''): Pick<ResultSheetData, 'rows' | 'got' | 'max' | 'pct'> {
  const cols = src.exams.map((e, i) => (!examId || e.id === examId ? i : -1)).filter((i) => i >= 0);
  const flat = src.subjects.flatMap((s) =>
    cols.flatMap((i) => {
      const m = s.marks[i];
      return m ? [{ subjectId: s.id, marksObtained: m.got, maxMarks: m.max }] : [];
    })
  );
  const total = classResult(flat, src.subjects.map((s) => s.id));
  const rows = src.subjects.map((s) => {
    const ms = cols.map((i) => s.marks[i]).filter((m): m is NonNullable<typeof m> => !!m);
    const base = { id: s.id, nameSomali: s.nameSomali || s.nameArabic || 'Maado', nameArabic: s.nameSomali ? s.nameArabic || '' : '' };
    if (ms.length === 0) return { ...base, got: null, max: null, grade: '—', remark: 'Buundo lama galin' };
    const got = r1(ms.reduce((a, m) => a + m.got, 0));
    const max = r1(ms.reduce((a, m) => a + m.max, 0));
    return {
      ...base,
      got,
      max,
      grade: gradeOf(max > 0 ? (got / max) * 100 : 0),
      remark: (ms.length === 1 && ms[0].remarks) || autoRemark(got, max),
    };
  });
  return { rows, got: total.got, max: total.max, pct: total.pct };
}

const gradeTone = (g: string) =>
  g.startsWith('A')
    ? 'bg-emerald-50 text-emerald-700'
    : g.startsWith('B')
    ? 'bg-blue-50 text-blue-700'
    : g.startsWith('C')
    ? 'bg-amber-50 text-amber-700'
    : g === '—'
    ? 'text-slate-400'
    : 'bg-red-50 text-red-700';

export const ResultTable: React.FC<{ data: Pick<ResultSheetData, 'rows' | 'got' | 'max' | 'pct'> }> = ({ data }) => {
  const passed = data.pct >= 50;
  const td = 'border border-slate-200 px-1.5 sm:px-3 py-2';
  return (
    <div className="overflow-x-auto bg-white">
      <table className="w-full border-collapse border border-slate-200 text-xs text-slate-800">
        <thead>
          <tr className="bg-slate-100 text-left">
            <th className={td}>Maadada<span className="hidden sm:inline"> (Subject)</span></th>
            <th className={`${td} text-center`}>Max<span className="hidden sm:inline"> Marks</span></th>
            <th className={`${td} text-center`}>Buundada</th>
            <th className={`${td} text-center`}>Heerka</th>
            <th className={td}>Faallo<span className="hidden sm:inline"> (Remarks)</span></th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.id}>
              <td className={`${td} font-medium`}>
                {r.nameSomali}
                {r.nameArabic && <span className="block text-[11px] font-arabic text-slate-400">{r.nameArabic}</span>}
              </td>
              <td className={`${td} text-center font-mono-numbers text-slate-500`}>{r.max ?? '—'}</td>
              <td className={`${td} text-center font-mono-numbers font-bold text-slate-900`}>{r.got ?? '—'}</td>
              <td className={`${td} text-center font-bold`}>
                <span className={`px-1.5 py-0.5 rounded text-[11px] ${gradeTone(r.grade)}`}>{r.grade}</span>
              </td>
              <td className={`${td} text-[11px] text-slate-600`}>{r.remark}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-teal-50/60 font-bold">
            <td className={td}>Isugeyn<span className="hidden sm:inline"> (Total / Average)</span>:</td>
            <td className={`${td} text-center font-mono-numbers`}>{data.max}</td>
            <td className={`${td} text-center font-mono-numbers text-[#005A51] text-sm`}>
              {data.got} ({data.pct.toFixed(1)}%)
            </td>
            <td colSpan={2} className={`${td} text-center ${passed ? 'text-emerald-700' : 'text-red-600'}`}>
              {passed ? 'Gudbay' : 'Dhacay'}
              <span className="hidden sm:inline"> ({passed ? 'Passed' : 'Failed'})</span>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
};

/** Warqadda rasmiga ah oo dhammaystiran (daabacaadda). */
export const ResultSheetPaper: React.FC<{ data: ResultSheetData }> = ({ data }) => {
  const { settings } = useApp();
  const info: [string, string][] = [
    ['Magaca Ardayga:', data.fullName],
    ['Student ID:', data.studentId],
    ['Fasalka:', data.className],
    ['Sanadka:', data.year],
  ];
  return (
    <div className="border border-slate-300 p-6 rounded-lg bg-white">
      <div className="text-center pb-3 border-b-2 border-[#005A51]">
        <div className="flex justify-center mb-1">
          <img src={settings.logoUrl || undefined} alt="Logo" className="w-14 h-14 object-contain" />
        </div>
        <h2 className="text-sm font-bold text-[#005A51] uppercase">{settings.institutionName}</h2>
        <p className="text-xs font-arabic text-amber-600">{settings.arabicName}</p>
        <div className="inline-block bg-teal-50 text-[#005A51] font-bold px-3 py-0.5 rounded text-xs mt-1 border border-teal-200">
          Warqadda Natiijada Imtixaanka (Academic Report Card) - {data.examTitle}
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 my-4 bg-slate-50 p-3 rounded text-xs border border-slate-200">
        {info.map(([k, v]) => (
          <div key={k}>
            <span className="text-slate-400 text-[10px] block">{k}</span>
            <span className="font-semibold text-slate-800">{v || '—'}</span>
          </div>
        ))}
      </div>
      <ResultTable data={data} />
      <div className="grid grid-cols-2 gap-8 pt-4 mt-4 border-t border-slate-200 text-xs text-center">
        {['Macallinka Fasalka', `Maamulaha Guud ee ${schoolBrand(settings).kind}`].map((t) => (
          <div key={t}>
            <div className="h-10 border-b border-slate-300"></div>
            <span className="font-semibold text-slate-700 block mt-1">{t}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

/** Natiijada shaashadda: dooro imtixaanka (ama wadarta), daabac, Excel. */
export const StudentResultView: React.FC<{
  source: SheetSource;
  student: { id: string; fullName: string };
  className: string;
  year: string;
  note?: React.ReactNode;
}> = ({ source, student, className, year, note }) => {
  const { openPrint } = useApp();
  const [examId, setExamId] = useState('');
  const active = source.exams.some((e) => e.id === examId) ? examId : '';
  const calc = sheetRows(source, active);
  const examTitle = active ? source.exams.find((e) => e.id === active)!.title : source.exams.map((e) => e.title).join(' + ');

  const print = () =>
    openPrint({
      type: 'report_card',
      sheet: { studentId: student.id, fullName: student.fullName, className, year, examTitle, ...calc },
    });
  const excel = () =>
    downloadCSV(
      `Natiijada_${student.id}_${year}.csv`,
      ['Maadada', 'المادة', 'Max Marks', 'Buundada', 'Heerka', 'Faallo'],
      [
        ...calc.rows.map((r) => [r.nameSomali, r.nameArabic, r.max ?? '', r.got ?? '', r.grade, r.remark]),
        ['Isugeyn', '', calc.max, calc.got, `${calc.pct.toFixed(1)}%`, calc.pct >= 50 ? 'Gudbay' : 'Dhacay'],
      ]
    );

  const btn =
    'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200';
  return (
    <div className="space-y-3">
      {source.exams.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {[{ id: '', title: 'Wadarta' }, ...source.exams].map((e) => (
            <button
              key={e.id || 'all'}
              type="button"
              onClick={() => setExamId(e.id)}
              className={`px-3 py-1.5 rounded-full border text-[11px] font-semibold ${
                active === e.id ? 'bg-[#005A51] text-white border-[#005A51]' : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {e.title}
            </button>
          ))}
        </div>
      )}
      <ResultTable data={calc} />
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        {note}
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={print} className={btn}>
            <Printer className="w-3.5 h-3.5" /> Daabac
          </button>
          <button type="button" onClick={excel} className={btn}>
            <Download className="w-3.5 h-3.5" /> Excel (CSV)
          </button>
        </div>
      </div>
    </div>
  );
};
