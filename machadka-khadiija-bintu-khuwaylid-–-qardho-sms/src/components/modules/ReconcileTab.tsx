/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { useApp } from '../../context/AppContext';
import { downloadCSV } from '../../utils/exportCsv';
import { Upload, CheckCircle2, AlertTriangle, XCircle, Download, FileSpreadsheet, Info, DollarSign } from 'lucide-react';

/**
 * Barbar dhigga merchant-ka (EVC Plus / Zaad / eDahab):
 * soo geli warbixinta merchant-ka (Excel / CSV), dooro bisha,
 * system-ku wuxuu isku eegayaa lacagaha la diiwaangeliyay iyo lacagaha merchant-ka soo galay.
 */

type Row = Record<string, unknown>;
type StatementRow = { idx: number; date: string; amount: number; phone: string; ref: string; name: string };

const normPhone = (v: unknown) => {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.startsWith('252')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  return d.length >= 9 ? d.slice(-9) : d;
};
const normRef = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const toAmount = (v: unknown) => {
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, ''));
  return isNaN(n) ? 0 : n;
};
const toDate = (v: unknown): string => {
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000));
    return isNaN(d.getTime()) ? '' : d.toISOString().substring(0, 10);
  }
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().substring(0, 10);
  const s = String(v ?? '').trim();
  let m = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
};

const guess = (headers: string[], words: string[]) =>
  headers.find((h) => words.some((w) => h.toLowerCase().includes(w))) || '';

interface Props {
  onRecordPayment: (studentId: string, amount: number, date: string, ref: string) => void;
}

export const ReconcileTab: React.FC<Props> = ({ onRecordPayment }) => {
  const { payments, students, classes, showToast } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [rawRows, setRawRows] = useState<Row[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [map, setMap] = useState({ date: '', amount: '', phone: '', ref: '', name: '' });
  const now = new Date();
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const [onlyEvc, setOnlyEvc] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Row>(sheet, { defval: '' });
      if (rows.length === 0) {
        setError('Faylku waa madhan yahay.');
        return;
      }
      const hs = Object.keys(rows[0]);
      setHeaders(hs);
      setRawRows(rows);
      setFileName(file.name);
      setMap({
        date: guess(hs, ['date', 'taariikh', 'time', 'waqti']),
        amount: guess(hs, ['credit', 'amount', 'lacag', 'qiime', 'value', 'total']),
        phone: guess(hs, ['phone', 'mobile', 'msisdn', 'sender', 'from', 'tel', 'number', 'account', 'lambar']),
        ref: guess(hs, ['ref', 'transaction', 'txn', 'trans', 'receipt', 'id']),
        name: guess(hs, ['name', 'magac']),
      });
      const firstDate = rows.map((r) => toDate(r[guess(hs, ['date', 'taariikh', 'time', 'waqti'])])).find(Boolean);
      if (firstDate) setMonth(firstDate.substring(0, 7));
    } catch {
      setError('Faylka lama akhrin karo. Hubi inuu yahay Excel (.xlsx/.xls) ama CSV.');
    }
  };

  const statement: StatementRow[] = useMemo(
    () =>
      rawRows
        .map((r, idx) => ({
          idx,
          date: map.date ? toDate(r[map.date]) : '',
          amount: map.amount ? toAmount(r[map.amount]) : 0,
          phone: map.phone ? normPhone(r[map.phone]) : '',
          ref: map.ref ? normRef(r[map.ref]) : '',
          name: map.name ? String(r[map.name] ?? '') : '',
        }))
        .filter((r) => r.amount > 0 && (!r.date || r.date.startsWith(month))),
    [rawRows, map, month]
  );

  const studentById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const studentsByPhone = useMemo(() => {
    const m = new Map<string, typeof students>();
    students.forEach((s) => {
      const p = normPhone(s.guardianPhone);
      if (p.length === 9) m.set(p, [...(m.get(p) || []), s]);
    });
    return m;
  }, [students]);
  const className = (id?: string) => {
    const c = classes.find((x) => x.id === id);
    return c ? `${c.name} · ${c.shift || 'Subax'}` : '';
  };

  const result = useMemo(() => {
    const sys = payments.filter(
      (p) => (p.paymentDate || '').startsWith(month) && (!onlyEvc || p.paymentMethod === 'EVC Plus')
    );
    const usedSys = new Set<string>();
    const usedRow = new Set<number>();
    const matched: { row: StatementRow; payId: string; how: string }[] = [];

    // 1) Reference number
    statement.forEach((row) => {
      if (!row.ref) return;
      const p = sys.find((x) => !usedSys.has(x.id) && normRef(x.referenceNumber) === row.ref);
      if (p) {
        usedSys.add(p.id);
        usedRow.add(row.idx);
        matched.push({ row, payId: p.id, how: 'Reference' });
      }
    });
    // 2) Phone + amount
    statement.forEach((row) => {
      if (usedRow.has(row.idx) || !row.phone) return;
      const p = sys.find((x) => {
        if (usedSys.has(x.id) || Math.abs(x.amount - row.amount) > 0.009) return false;
        const st = studentById.get(x.studentId);
        return st && normPhone(st.guardianPhone) === row.phone;
      });
      if (p) {
        usedSys.add(p.id);
        usedRow.add(row.idx);
        matched.push({ row, payId: p.id, how: 'Taleefan + Lacag' });
      }
    });
    // 3) Amount + same date (only when unique)
    statement.forEach((row) => {
      if (usedRow.has(row.idx) || !row.date) return;
      const cands = sys.filter(
        (x) => !usedSys.has(x.id) && Math.abs(x.amount - row.amount) <= 0.009 && x.paymentDate === row.date
      );
      if (cands.length === 1) {
        usedSys.add(cands[0].id);
        usedRow.add(row.idx);
        matched.push({ row, payId: cands[0].id, how: 'Lacag + Taariikh' });
      }
    });

    const onlyMerchant = statement.filter((r) => !usedRow.has(r.idx));
    const onlySystem = sys.filter((p) => !usedSys.has(p.id));
    const merchantTotal = statement.reduce((s, r) => s + r.amount, 0);
    const systemTotal = sys.reduce((s, p) => s + p.amount, 0);
    return { sys, matched, onlyMerchant, onlySystem, merchantTotal, systemTotal };
  }, [payments, statement, month, onlyEvc, studentById]);

  const money = (n: number) => `$${n.toFixed(2)}`;
  const diff = result.merchantTotal - result.systemTotal;

  const exportCsv = () => {
    const rows: (string | number)[][] = [];
    result.matched.forEach((m) => {
      const p = payments.find((x) => x.id === m.payId);
      const st = p ? studentById.get(p.studentId) : undefined;
      rows.push(['La isku helay', m.row.date, m.row.amount, m.row.phone, m.row.ref, st?.fullName || '', p?.id || '', m.how]);
    });
    result.onlyMerchant.forEach((r) => {
      const sug = (studentsByPhone.get(r.phone) || []).map((s) => s.fullName).join(' / ');
      rows.push(['Merchant-ka oo keliya', r.date, r.amount, r.phone, r.ref, sug, '', 'Lama diiwaangelin']);
    });
    result.onlySystem.forEach((p) => {
      const st = studentById.get(p.studentId);
      rows.push(['System-ka oo keliya', p.paymentDate, p.amount, normPhone(st?.guardianPhone), normRef(p.referenceNumber), st?.fullName || '', p.id, 'Merchant-ka kuma jiro']);
    });
    downloadCSV(`barbar-dhig-merchant-${month}.csv`, ['Xaaladda', 'Taariikh', 'Lacag', 'Taleefan', 'Reference', 'Ardayga', 'Rasiid', 'Faallo'], rows);
    showToast('Warbixinta barbar dhigga waa la soo dejiyay.');
  };

  const card = 'bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800';
  const sel =
    'w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100';

  return (
    <div className="space-y-4 text-xs">
      {/* Upload + settings */}
      <div className={`${card} p-4 space-y-3`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Barbar dhig Merchant-ka (EVC Plus / Zaad / eDahab)</h3>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">
              Soo geli warbixinta merchant-ka ee bisha (Excel ama CSV). System-ku wuxuu isku eegayaa lacagaha la diiwaangeliyay iyo
              kuwa merchant-ka soo galay.
            </p>
          </div>
          <div className="flex gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = '';
              }}
            />
            <button
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 font-bold text-white bg-[#005A51] hover:bg-[#004841] rounded-lg"
            >
              <Upload className="w-3.5 h-3.5" />
              {fileName ? 'Beddel faylka' : 'Soo geli warbixinta'}
            </button>
            {rawRows.length > 0 && (
              <button
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Soo dejiso natiijada
              </button>
            )}
          </div>
        </div>

        {error && <p className="text-red-600 dark:text-red-400 font-semibold">{error}</p>}

        {fileName && (
          <>
            <p className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <b>{fileName}</b> · {rawRows.length} saf
            </p>
            <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">Bisha</label>
                <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={sel} />
              </div>
              {(
                [
                  ['date', 'Tiirka taariikhda'],
                  ['amount', 'Tiirka lacagta *'],
                  ['phone', 'Tiirka taleefanka'],
                  ['ref', 'Tiirka reference'],
                  ['name', 'Tiirka magaca'],
                ] as const
              ).map(([k, label]) => (
                <div key={k}>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">{label}</label>
                  <select value={map[k]} onChange={(e) => setMap({ ...map, [k]: e.target.value })} className={sel}>
                    <option value="">— ma jiro —</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
              <input type="checkbox" checked={onlyEvc} onChange={(e) => setOnlyEvc(e.target.checked)} className="accent-[#005A51]" />
              System-ka ka eeg lacagaha EVC Plus oo keliya (ka reeb Cash, Bank)
            </label>
          </>
        )}
      </div>

      {rawRows.length === 0 ? (
        <div className={`${card} p-6 flex items-start gap-3 text-slate-600 dark:text-slate-300`}>
          <Info className="w-5 h-5 text-sky-500 shrink-0" />
          <div className="space-y-1">
            <p>
              <b>Sida loo isticmaalo:</b> ka soo deji warbixinta (statement) merchant-kaaga EVC Plus / WaafiPay / Zaad oo ah Excel ama
              CSV, kadibna halkan ku soo geli.
            </p>
            <p>
              System-ku wuxuu isku eegayaa: <b>1)</b> lambarka reference-ka, <b>2)</b> taleefanka waalidka + lacagta, <b>3)</b> lacagta +
              taariikhda.
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { l: 'Merchant-ka', v: money(result.merchantTotal), s: `${statement.length} lacag-bixin`, c: 'text-slate-900 dark:text-white' },
              { l: 'System-ka', v: money(result.systemTotal), s: `${result.sys.length} rasiid`, c: 'text-slate-900 dark:text-white' },
              {
                l: 'Farqiga',
                v: `${diff >= 0 ? '+' : ''}${money(diff)}`,
                s: Math.abs(diff) < 0.01 ? 'Waa isku mid ✓' : diff > 0 ? 'Lacag aan la diiwaangelin' : 'Rasiid aan lacag lahayn',
                c: Math.abs(diff) < 0.01 ? 'text-emerald-600' : 'text-rose-600',
              },
              { l: 'La isku helay', v: String(result.matched.length), s: 'si sax ah', c: 'text-emerald-600' },
              {
                l: 'Aan la isku helin',
                v: String(result.onlyMerchant.length + result.onlySystem.length),
                s: `${result.onlyMerchant.length} merchant · ${result.onlySystem.length} system`,
                c: 'text-amber-600',
              },
            ].map((k) => (
              <div key={k.l} className={`${card} p-3`}>
                <p className="text-slate-500 dark:text-slate-400">{k.l}</p>
                <p className={`text-xl font-extrabold font-mono-numbers ${k.c}`}>{k.v}</p>
                <p className="text-[11px] text-slate-400">{k.s}</p>
              </div>
            ))}
          </div>

          {/* Only in merchant */}
          <div className={`${card} overflow-hidden`}>
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              Lacag merchant-ka soo gashay laakiin system-ka aan lagu diiwaangelin ({result.onlyMerchant.length})
            </div>
            {result.onlyMerchant.length === 0 ? (
              <p className="px-4 py-4 text-slate-500 dark:text-slate-400">Ma jiraan. ✓</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-left text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60">
                      <th className="px-4 py-2">Taariikh</th>
                      <th className="px-3 py-2">Taleefan</th>
                      <th className="px-3 py-2">Magaca (merchant)</th>
                      <th className="px-3 py-2">Reference</th>
                      <th className="px-3 py-2 text-right">Lacag</th>
                      <th className="px-4 py-2">Ardayga la soo jeediyay</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {result.onlyMerchant.map((r) => {
                      const sug = studentsByPhone.get(r.phone) || [];
                      return (
                        <tr key={r.idx}>
                          <td className="px-4 py-2 font-mono-numbers">{r.date || '—'}</td>
                          <td className="px-3 py-2 font-mono-numbers">{r.phone || '—'}</td>
                          <td className="px-3 py-2">{r.name || '—'}</td>
                          <td className="px-3 py-2 font-mono-numbers">{r.ref || '—'}</td>
                          <td className="px-3 py-2 text-right font-mono-numbers font-bold">{money(r.amount)}</td>
                          <td className="px-4 py-2">
                            {sug.length === 0 ? (
                              <span className="text-slate-400">Lambarkan arday laguma hayo</span>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {sug.map((st) => (
                                  <button
                                    key={st.id}
                                    onClick={() => onRecordPayment(st.id, r.amount, r.date, r.ref)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#005A51] text-white font-semibold hover:bg-[#004841]"
                                    title={className(st.classId)}
                                  >
                                    <DollarSign className="w-3 h-3" />
                                    {st.fullName}
                                  </button>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Only in system */}
          <div className={`${card} overflow-hidden`}>
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
              <XCircle className="w-4 h-4 text-rose-500" />
              Rasiid system-ka ku jira laakiin lacagtiisu merchant-ka kuma jirto ({result.onlySystem.length})
            </div>
            {result.onlySystem.length === 0 ? (
              <p className="px-4 py-4 text-slate-500 dark:text-slate-400">Ma jiraan. ✓</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-left text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60">
                      <th className="px-4 py-2">Rasiid</th>
                      <th className="px-3 py-2">Taariikh</th>
                      <th className="px-3 py-2">Ardayga</th>
                      <th className="px-3 py-2">Habka</th>
                      <th className="px-3 py-2">Reference</th>
                      <th className="px-4 py-2 text-right">Lacag</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {result.onlySystem.map((p) => {
                      const st = studentById.get(p.studentId);
                      return (
                        <tr key={p.id}>
                          <td className="px-4 py-2 font-mono-numbers">{p.id}</td>
                          <td className="px-3 py-2 font-mono-numbers">{p.paymentDate}</td>
                          <td className="px-3 py-2 font-semibold">{st?.fullName || p.studentId}</td>
                          <td className="px-3 py-2">{p.paymentMethod}</td>
                          <td className="px-3 py-2 font-mono-numbers">{p.referenceNumber}</td>
                          <td className="px-4 py-2 text-right font-mono-numbers font-bold">{money(p.amount)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {result.onlySystem.length > 0 && (
              <p className="px-4 py-2 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
                Kuwa Cash ama Bank lagu bixiyay merchant-ka kuma jiraan. Calaamadee "EVC Plus oo keliya" si aad u aragto kuwa dhab ahaan
                maqan.
              </p>
            )}
          </div>

          {/* Matched */}
          <details className={`${card} overflow-hidden`}>
            <summary className="px-4 py-3 cursor-pointer flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              La isku helay ({result.matched.length})
            </summary>
            <div className="overflow-x-auto border-t border-slate-100 dark:border-slate-800">
              <table className="w-full">
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {result.matched.map((m) => {
                    const p = payments.find((x) => x.id === m.payId);
                    const st = p ? studentById.get(p.studentId) : undefined;
                    return (
                      <tr key={m.payId}>
                        <td className="px-4 py-2 font-mono-numbers">{m.row.date}</td>
                        <td className="px-3 py-2 font-semibold">{st?.fullName}</td>
                        <td className="px-3 py-2 font-mono-numbers">{p?.id}</td>
                        <td className="px-3 py-2 text-slate-500">{m.how}</td>
                        <td className="px-4 py-2 text-right font-mono-numbers font-bold text-emerald-600">{money(m.row.amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </div>
  );
};
