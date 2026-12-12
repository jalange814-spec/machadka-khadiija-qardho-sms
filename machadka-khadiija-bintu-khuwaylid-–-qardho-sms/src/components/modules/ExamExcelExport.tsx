import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useApp } from '../../context/AppContext';
import { getSubjectsForClass } from '../../utils/classSubjects';
import { X, Download, FileSpreadsheet } from 'lucide-react';

/**
 * Ka dhoofi natiijooyinka imtixaanka (Excel .xlsx):
 *  - Bille oo keliya, Kalka dambe oo keliya, ama labada oo la isku daray (Bille + Kalka + Wadar maado kasta).
 *  - Hal fasal ama dhammaan fasallada (fasal kasta xaashi gooni ah).
 */

type Mode = 'bille' | 'final' | 'both';

interface Props {
  defaultClassId: string;
  onClose: () => void;
}

const sheetName = (raw: string, used: Set<string>) => {
  let base = raw.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Fasal';
  let name = base;
  let i = 2;
  while (used.has(name)) name = `${base.slice(0, 25)} ${i++}`;
  used.add(name);
  return name;
};

const pct = (got: number, max: number) => (max > 0 ? Math.round((got / max) * 1000) / 10 : 0);

export const ExamExcelExport: React.FC<Props> = ({ defaultClassId, onClose }) => {
  const { classes, subjects, students, exams, marks, settings, showToast } = useApp();

  const guessBille = exams.find((e) => /month|bil/i.test(`${e.term} ${e.title}`))?.id || exams[0]?.id || '';
  const guessFinal =
    exams.find((e) => e.id !== guessBille && /final|dambe|kal/i.test(`${e.term} ${e.title}`))?.id ||
    exams.find((e) => e.id !== guessBille)?.id ||
    '';

  const [mode, setMode] = useState<Mode>('both');
  const [classId, setClassId] = useState<string>(defaultClassId || 'all');
  const [billeId, setBilleId] = useState(guessBille);
  const [finalId, setFinalId] = useState(guessFinal);

  const classLabel = (id: string) => {
    const c = classes.find((x) => x.id === id);
    return c ? `${c.name} (${c.section}) · ${c.shift || 'Subax'}` : id;
  };

  const markOf = useMemo(() => {
    const m = new Map<string, { got: number; max: number }>();
    marks.forEach((x) => m.set(`${x.examId}|${x.studentId}|${x.subjectId}`, { got: Number(x.marksObtained) || 0, max: Number(x.maxMarks) || 0 }));
    return m;
  }, [marks]);

  const examMax = (id: string) => exams.find((e) => e.id === id)?.maxMarks || 0;

  const buildSheet = (cid: string) => {
    const subs = getSubjectsForClass(subjects, classes, cid, { includeUnassigned: false });
    const studs = students
      .filter((s) => s.classId === cid && s.status === 'Active')
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
    const subName = (s: (typeof subs)[number]) => `${s.nameSomali}${s.nameArabic ? ` (${s.nameArabic})` : ''}`;

    const title = [
      [settings?.institutionName || 'Machadka Khadiija Bintu Khuwaylid – Qardho'],
      [
        `${classLabel(cid)} · ${
          mode === 'bille'
            ? exams.find((e) => e.id === billeId)?.title || 'Bille'
            : mode === 'final'
            ? exams.find((e) => e.id === finalId)?.title || 'Kalka dambe'
            : 'Bille + Kalka dambe (isku dar)'
        }`,
      ],
      [],
    ];

    let header: string[] = [];
    const rows: (string | number)[][] = [];

    if (mode !== 'both') {
      const exId = mode === 'bille' ? billeId : finalId;
      header = ['#', 'ID', 'Magaca Ardayga', ...subs.map(subName), 'Wadarta', 'Ugu badnaan', 'Boqolley %'];
      studs.forEach((st, i) => {
        let tot = 0;
        let max = 0;
        const cells = subs.map((sb) => {
          const m = markOf.get(`${exId}|${st.id}|${sb.id}`);
          if (!m) return '';
          tot += m.got;
          max += m.max || examMax(exId);
          return m.got;
        });
        rows.push([i + 1, st.id, st.fullName, ...cells, max ? tot : '', max || '', max ? pct(tot, max) : '']);
      });
    } else {
      header = ['#', 'ID', 'Magaca Ardayga'];
      subs.forEach((sb) => header.push(`${subName(sb)} · Bille`, `${subName(sb)} · Kalka dambe`, `${subName(sb)} · Wadar`));
      header.push('Wadarta Bille', 'Wadarta Kalka dambe', 'Wadarta Guud', 'Ugu badnaan', 'Boqolley %');
      studs.forEach((st, i) => {
        let tb = 0;
        let tf = 0;
        let max = 0;
        const cells: (string | number)[] = [];
        subs.forEach((sb) => {
          const b = markOf.get(`${billeId}|${st.id}|${sb.id}`);
          const f = markOf.get(`${finalId}|${st.id}|${sb.id}`);
          if (b) {
            tb += b.got;
            max += b.max || examMax(billeId);
          }
          if (f) {
            tf += f.got;
            max += f.max || examMax(finalId);
          }
          cells.push(b ? b.got : '', f ? f.got : '', b || f ? (b?.got || 0) + (f?.got || 0) : '');
        });
        const tot = tb + tf;
        rows.push([i + 1, st.id, st.fullName, ...cells, max ? tb : '', max ? tf : '', max ? tot : '', max || '', max ? pct(tot, max) : '']);
      });
    }

    const ws = XLSX.utils.aoa_to_sheet([...title, header, ...rows]);
    ws['!cols'] = header.map((h, i) => ({ wch: i === 2 ? 28 : i < 2 ? 12 : Math.min(Math.max(10, h.length * 0.6), 22) }));
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(0, header.length - 1) } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: Math.max(0, header.length - 1) } },
    ];
    return { ws, count: studs.length };
  };

  const doExport = () => {
    if ((mode !== 'final' && !billeId) || (mode !== 'bille' && !finalId)) {
      showToast('Dooro imtixaanka.');
      return;
    }
    if (mode === 'both' && billeId === finalId) {
      showToast('Bille iyo Kalka dambe waa inay kala duwanaadaan.');
      return;
    }
    const wb = XLSX.utils.book_new();
    const used = new Set<string>();
    const ids = classId === 'all' ? classes.map((c) => c.id) : [classId];
    let total = 0;
    ids.forEach((cid) => {
      const { ws, count } = buildSheet(cid);
      if (classId === 'all' && count === 0) return;
      total += count;
      const c = classes.find((x) => x.id === cid);
      XLSX.utils.book_append_sheet(wb, ws, sheetName(`${c?.name || cid} ${c?.shift || ''}`, used));
    });
    if (wb.SheetNames.length === 0) {
      showToast('Fasalkan arday kuma jiro.');
      return;
    }
    const tag = mode === 'bille' ? 'Bille' : mode === 'final' ? 'Kalka-dambe' : 'Bille-iyo-Kalka';
    const who = classId === 'all' ? 'Dhammaan-fasallada' : classLabel(classId).replace(/[\\/:*?"<>|·()]/g, '').replace(/\s+/g, '-');
    XLSX.writeFile(wb, `Natiijooyinka-${tag}-${who}.xlsx`);
    showToast(`Excel waa la soo dejiyay: ${total} arday, ${wb.SheetNames.length} xaashi.`);
    onClose();
  };

  const modeBtn = (m: Mode, label: string, hint: string) => (
    <button
      type="button"
      onClick={() => setMode(m)}
      className={`text-left px-3 py-2 rounded-lg border ${
        mode === m ? 'border-[#005A51] bg-teal-50 dark:bg-teal-900/30 text-[#005A51] dark:text-teal-200' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
      }`}
    >
      <div className="font-bold">{label}</div>
      <div className="text-[11px] opacity-80">{hint}</div>
    </button>
  );

  const sel = 'mt-1 w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 rounded-lg';

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-start justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-lg w-full border border-slate-200 dark:border-slate-800 text-xs my-10">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="font-bold text-sm flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Ka soo deji natiijooyinka (Excel)
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {modeBtn('bille', 'Bille', 'Imtixaanka bilaha oo keliya')}
            {modeBtn('final', 'Kalka dambe', 'Imtixaanka dambe oo keliya')}
            {modeBtn('both', 'Labada isku dar', 'Bille + Kalka + Wadar')}
          </div>
          <label className="block">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Fasalka</span>
            <select value={classId} onChange={(e) => setClassId(e.target.value)} className={sel}>
              <option value="all">Dhammaan fasallada (fasal kasta xaashi gooni ah)</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {classLabel(c.id)}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            {mode !== 'final' && (
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Imtixaanka Bille</span>
                <select value={billeId} onChange={(e) => setBilleId(e.target.value)} className={sel}>
                  {exams.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {mode !== 'bille' && (
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Imtixaanka Kalka dambe</span>
                <select value={finalId} onChange={(e) => setFinalId(e.target.value)} className={sel}>
                  {exams.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            Maadooyinka aan la buuxin waa bannaan yihiin. Wadarta iyo boqolleyda waxaa lagu xisaabiyaa dhibcaha la geliyey oo keliya.
          </p>
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 border-t border-slate-100 dark:border-slate-800">
          <button onClick={onClose} className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-lg">
            Ka noqo
          </button>
          <button
            onClick={doExport}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" /> Soo deji Excel
          </button>
        </div>
      </div>
    </div>
  );
};
