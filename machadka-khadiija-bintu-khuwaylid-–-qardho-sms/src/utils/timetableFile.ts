/**
 * Akhri jadwal ku jira Word (.docx), Excel (.xlsx/.xls/.csv) ama PDF (qoraal leh).
 * Fayl kasta waxaa loo beddelaa shaxo (rows × cells), kaddibna shaxda ayaa laga fahmaa
 * maalinta, xiisadda, maadada iyo macallinka. Wax lama keydiyo halkan.
 */
import * as XLSX from 'xlsx';
import type { SchoolClass, StudyShift, Teacher, TimetableSlot } from '../types';
import { somaliNameToArabic } from './somaliToArabic';

export type Day = TimetableSlot['day'];
export interface RawTable {
  title: string;
  rows: string[][];
}
export interface ParsedEntry {
  day: Day;
  period: number;
  subject: string;
  teacher: string;
}
export interface ParsedTable {
  id: string;
  file: string;
  title: string;
  shiftHint?: StudyShift;
  entries: ParsedEntry[];
}

// ---------------------------------------------------------------- qoraalka
export const normText = (s: string) =>
  (s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[’`´]/g, "'")
    .replace(/\s+/g, '')
    .trim();

const DAYS: Record<string, Day> = {};
(
  [
    ['Sabti', ['sabti', 'sat', 'saturday', 'السبت']],
    ['Axad', ['axad', 'sun', 'sunday', 'الأحد']],
    ['Isniin', ['isniin', 'mon', 'monday', 'الاثنين', 'الأثنين']],
    ['Talaado', ['talaado', 'salaasa', 'tue', 'tuesday', 'الثلاثاء', 'الثلثاء']],
    ['Arbaco', ['arbaco', 'arbaca', 'wed', 'wednesday', 'الأربعاء']],
    ['Khamiis', ['khamiis', 'thu', 'thursday', 'الخميس']],
  ] as [Day, string[]][]
).forEach(([d, names]) => names.forEach((n) => (DAYS[normText(n)] = d)));
export const dayOf = (s: string): Day | undefined => DAYS[normText(s).replace(/[:.،]/g, '')];

const ORDINALS: [string, number][] = [
  ['الأولى', 1], ['الأول', 1], ['الثانية', 2], ['الثاني', 2], ['الثالثة', 3], ['الثالث', 3], ['الرابعة', 4], ['الرابع', 4],
  ['الخامسة', 5], ['الخامس', 5], ['السادسة', 6], ['السادس', 6], ['السابعة', 7], ['السابع', 7], ['الثامنة', 8], ['الثامن', 8],
  ['التاسع', 9], ['العاشر', 10],
].map(([w, n]) => [normText(w as string), n as number]);

/** Lambarka xiisadda ee madaxa tiirka: "الحصة الثالثة", "Xiisadda 3aad", "3" */
function periodOf(s: string): number | undefined {
  const t = normText(s);
  if (!t || dayOf(s)) return undefined;
  const isHead = /الحصه|حصه|xiisad|cashar|period|lesson/.test(t);
  const ord = ORDINALS.find(([w]) => t.includes(w));
  if (isHead && ord) return ord[1];
  const num = s.normalize('NFKC').match(isHead ? /(\d{1,2})/ : /^\s*(\d{1,2})\s*(?:aad|\n|\(|$)/i);
  const n = num ? Number(num[1]) : NaN;
  return n >= 1 && n <= 12 ? n : undefined;
}

export function shiftHintOf(s: string): StudyShift | undefined {
  const t = normText(s);
  if (/صباح|subax|morning/.test(t)) return 'Subax';
  if (/مساي|مساء|مسائ|galab|afternoon/.test(t)) return 'Galab';
  if (/ليل|habeen|evening|night/.test(t)) return 'Habeen';
  return undefined;
}

const TEACHER_WORD = /(?:[أاإ]ستاذ[ةه]?|معلم[ةه]?|macallin(?:ka|ad|adda)?|mac\.|teacher)\s*[:：.\-]?\s*/i;
const tidy = (s: string) =>
  s
    .replace(/[:：]/g, ' ')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s/|,\-–]+|[\s/|,\-–]+$/g, '')
    .trim();

/** "السيرة أستاذ:عينانشي" | "Xisaab / Khadar" | "Xisaab⏎Khadar" -> maado + macallin */
export function splitCell(raw: string): { subject: string; teacher: string } | null {
  const text = (raw || '').normalize('NFKC');
  if (!tidy(text)) return null;
  const m = text.match(TEACHER_WORD);
  if (m && m.index !== undefined && tidy(text.slice(0, m.index))) {
    return { subject: tidy(text.slice(0, m.index)), teacher: tidy(text.slice(m.index + m[0].length)) };
  }
  const parts = text.split(/\n|\s+[/|–-]\s+/).map(tidy).filter(Boolean);
  const par = parts.length === 1 && parts[0].match(/^(.+?)\s*\((.+)\)$/);
  if (par) return { subject: tidy(par[1]), teacher: tidy(par[2]) };
  return parts.length ? { subject: parts[0], teacher: parts.slice(1).join(' ') } : null;
}

// ---------------------------------------------------------------- shax -> casharro
interface Found {
  title: string;
  entries: ParsedEntry[];
}

function readGrid(table: RawTable): Found[] {
  const rows = table.rows;
  const out: Found[] = [];
  let title = table.title;
  let cols: Map<number, { period?: number; day?: Day }> | null = null;
  let keyCol = -1;
  let current: Found | null = null;
  let last: Day | number | undefined;
  const flush = () => {
    if (current && current.entries.length) out.push(current);
    current = null;
  };

  rows.forEach((row) => {
    const filled = row.filter((c) => tidy(c));
    if (!filled.length) return;
    const periods = new Map<number, { period?: number; day?: Day }>();
    const days = new Map<number, { period?: number; day?: Day }>();
    row.forEach((c, i) => {
      const d = dayOf(c);
      const p = periodOf(c);
      if (d) days.set(i, { day: d });
      else if (p) periods.set(i, { period: p });
    });
    const header = periods.size >= 2 && days.size === 0 ? periods : days.size >= 2 && periods.size <= 1 ? days : null;
    if (header) {
      flush();
      cols = header;
      keyCol = -1;
      last = undefined;
      current = { title, entries: [] };
      return;
    }
    if (!cols) {
      // qoraal ka horreeya madaxa shaxda = magaca fasalka
      if (filled.length <= 2) title = filled.map(tidy).join(' ');
      return;
    }
    const byDay = [...cols.values()].some((v) => v.period);
    let key: Day | number | undefined;
    row.forEach((c, i) => {
      if (key !== undefined || (keyCol >= 0 && i !== keyCol) || cols!.has(i)) return;
      const k = byDay ? dayOf(c) : periodOf(c);
      if (k !== undefined) {
        key = k;
        keyCol = i;
      }
    });
    if (key === undefined) {
      if (filled.length === 1 || (filled.length <= 2 && !row.some((c, i) => cols!.has(i) && tidy(c)))) {
        // magaca fasalka xiga (shaxo badan oo hal xaashi ku jira)
        flush();
        cols = null;
        title = filled.map(tidy).join(' ');
      }
      return;
    }
    last = key;
    cols.forEach((h, i) => {
      const cell = splitCell(row[i] || '');
      if (!cell || !current) return;
      const day = (byDay ? last : h.day) as Day;
      const period = (byDay ? h.period : last) as number;
      if (current.entries.some((e) => e.day === day && e.period === period)) return;
      current.entries.push({
        day,
        period,
        subject: cell.subject,
        teacher: cell.teacher,
      });
    });
  });
  flush();
  return out;
}

/** Liis dheer: fasal, maalin, xiisad, maado, macallin (qaabkii CSV-ga hore) */
function readList(table: RawTable): Found[] {
  const groups = new Map<string, ParsedEntry[]>();
  table.rows.forEach((r) => {
    const day = dayOf(r[1] || '');
    const period = Number((r[2] || '').match(/\d+/)?.[0]);
    if (!tidy(r[0] || '') || !day || !period || period > 12 || !tidy(r[3] || '')) return;
    const k = tidy(r[0]);
    groups.set(k, [...(groups.get(k) || []), { day, period, subject: tidy(r[3]), teacher: tidy(r[4] || '') }]);
  });
  return [...groups.entries()].map(([title, entries]) => ({ title, entries }));
}

export function tablesToTimetables(raw: RawTable[], file: string, wholeText = ''): ParsedTable[] {
  const fileHint = shiftHintOf(`${wholeText} ${raw.map((r) => r.title).join(' ')}`) || shiftHintOf(file);
  const out: ParsedTable[] = [];
  raw.forEach((t) => {
    const found = readGrid(t);
    (found.length ? found : readList(t)).forEach((f) =>
      out.push({
        id: `${file}-${out.length}`,
        file,
        title: f.title || t.title || `Shax ${out.length + 1}`,
        shiftHint: shiftHintOf(f.title) || fileHint,
        entries: f.entries,
      })
    );
  });
  return out;
}

// ---------------------------------------------------------------- Word (.docx)
async function readZipEntry(buf: ArrayBuffer, name: string): Promise<string | null> {
  const v = new DataView(buf);
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return null;
  let p = v.getUint32(end + 16, true);
  const count = v.getUint16(end + 10, true);
  for (let i = 0; i < count; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) return null;
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    if (new TextDecoder().decode(new Uint8Array(buf, p + 46, nameLen)) === name) {
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = new Uint8Array(buf, start, size);
      if (method === 0) return new TextDecoder().decode(data);
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(stream).text();
    }
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return null;
}

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const kids = (el: Element, tag: string) => Array.from(el.children).filter((c) => c.namespaceURI === W && c.localName === tag);
const paraText = (p: Element) => {
  let s = '';
  Array.from(p.getElementsByTagNameNS(W, '*')).forEach((n) => {
    if (n.localName === 't') s += n.textContent || '';
    else if (n.localName === 'br') s += '\n';
    else if (n.localName === 'tab') s += ' ';
  });
  return s;
};

export async function readDocx(buf: ArrayBuffer): Promise<{ tables: RawTable[]; text: string }> {
  const xml = await readZipEntry(buf, 'word/document.xml');
  if (!xml) throw new Error('Faylka Word-ka lama furi karo. Ku keydi .docx, kaddibna isku day.');
  const body = new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagNameNS(W, 'body')[0];
  const blocks = Array.from(body?.children || []).filter((e) => e.localName === 'p' || e.localName === 'tbl');
  const text = blocks.filter((e) => e.localName === 'p').map(paraText).join('\n');
  const tables: RawTable[] = [];
  blocks.forEach((el, idx) => {
    if (el.localName !== 'tbl') return;
    const near = (step: 1 | -1) => {
      for (let i = idx + step; i >= 0 && i < blocks.length && blocks[i].localName === 'p'; i += step) {
        const t = tidy(paraText(blocks[i]));
        if (t) return t;
      }
      return '';
    };
    // Shax "sabbaynaysa" (floating): cinwaanku wuxuu ku qoran yahay baaragaraafka xiga, laakiin korka ayuu ka muuqdaa
    const float = el.getElementsByTagNameNS(W, 'tblpPr')[0];
    const below = float && Number(float.getAttributeNS(W, 'tblpY') || 0) >= 400;
    const title = below ? near(1) || near(-1) : near(-1) || near(1);
    const widths = Array.from(el.getElementsByTagNameNS(W, 'gridCol')).map((g) => Number(g.getAttributeNS(W, 'w') || 1));
    const trs = kids(el, 'tr').map((tr) =>
      kids(tr, 'tc').map((tc) => ({
        span: Number(tc.getElementsByTagNameNS(W, 'gridSpan')[0]?.getAttributeNS(W, 'val') || 1),
        text: kids(tc, 'p').map(paraText).join('\n'),
      }))
    );
    const head = trs.find((r) => r.filter((c) => periodOf(c.text)).length >= 2) || trs[0] || [];
    const place = (cells: { span: number; text: string }[]) => {
      let g = 0;
      return cells.map((c) => {
        const from = widths.slice(0, g).reduce((a, b) => a + b, 0);
        g += c.span;
        return { text: c.text, from, to: widths.slice(0, g).reduce((a, b) => a + b, 0) };
      });
    };
    const headBox = place(head);
    const rows = trs.map((cells) => {
      if (cells.length === head.length) return cells.map((c) => c.text);
      // unugyo la isku daray: tiir kasta oo ay daboolaan
      const boxes = place(cells);
      return headBox.map((h) => boxes.find((b) => b.from <= (h.from + h.to) / 2 && b.to >= (h.from + h.to) / 2)?.text || '');
    });
    tables.push({ title, rows });
  });
  return { tables, text };
}

// ---------------------------------------------------------------- PDF
interface Seg { a: number; b: number; at: number }
interface Txt { s: string; x: number; y: number; h: number }

const cluster = (v: number[], tol = 3) => {
  const out: number[] = [];
  [...v].sort((a, b) => a - b).forEach((n) => {
    if (!out.length || n - out[out.length - 1] > tol) out.push(n);
  });
  return out;
};
const mul = (m: number[], n: number[]) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Unug gudihiis: saf saf, kan Carabiga ah midig ilaa bidix */
const joinText = (items: Txt[]) => {
  const lines: Txt[][] = [];
  [...items].sort((a, b) => b.y - a.y).forEach((t) => {
    const line = lines.find((l) => Math.abs(l[0].y - t.y) < Math.max(3, t.h * 0.5));
    if (line) line.push(t);
    else lines.push([t]);
  });
  return lines
    .map((l) => {
      const rtl = l.some((t) => /[\u0600-\u06FF\uFB50-\uFEFF]/.test(t.s));
      return l.sort((a, b) => (rtl ? b.x - a.x : a.x - b.x)).map((t) => t.s).join('');
    })
    .join('\n');
};

export async function readPdf(buf: ArrayBuffer, base = '/vendor/pdfjs/'): Promise<{ tables: RawTable[]; text: string }> {
  const url = `${base}pdf.min.js`;
  const pdfjs = await import(/* @vite-ignore */ url);
  pdfjs.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.js`;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
  const tables: RawTable[] = [];
  let all = '';
  let lastCols: number[] = [];
  for (let n = 1; n <= Math.min(doc.numPages, 40); n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    const texts: Txt[] = content.items
      .filter((i: any) => typeof i.str === 'string' && i.str)
      // xarafka "لا" PDF-yo badan ayaa kala rogaya: "األحد" -> "الأحد"
      .map((i: any) => ({ s: i.str.normalize('NFKC').replace(/ا([أإآا])ل/g, 'ال$1').replace(/البالغة/g, 'البلاغة').replace(/الإمالء/g, 'الإملاء').replace(/الثالثاء/g, 'الثلاثاء'), x: i.transform[4] + (i.width || 0) / 2, y: i.transform[5], h: i.height || 10 }));
    all += `\n${texts.map((t) => t.s).join(' ')}`;

    // xariiqyada shaxda
    const ops = await page.getOperatorList();
    const H: Seg[] = [];
    const V: Seg[] = [];
    let m = [1, 0, 0, 1, 0, 0];
    const stack: number[][] = [];
    const seg = (x1: number, y1: number, x2: number, y2: number) => {
      const p = (x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
      const [ax, ay] = p(x1, y1);
      const [bx, by] = p(x2, y2);
      if (Math.abs(ay - by) < 1.5 && Math.abs(ax - bx) > 4) H.push({ a: Math.min(ax, bx), b: Math.max(ax, bx), at: (ay + by) / 2 });
      else if (Math.abs(ax - bx) < 1.5 && Math.abs(ay - by) > 4) V.push({ a: Math.min(ay, by), b: Math.max(ay, by), at: (ax + bx) / 2 });
    };
    ops.fnArray.forEach((fn: number, i: number) => {
      const args = ops.argsArray[i];
      if (fn === pdfjs.OPS.save) stack.push(m);
      else if (fn === pdfjs.OPS.restore) m = stack.pop() || m;
      else if (fn === pdfjs.OPS.transform) m = mul(m, args);
      else if (fn === pdfjs.OPS.paintFormXObjectBegin) {
        stack.push(m);
        if (args?.[0]) m = mul(m, args[0]);
      } else if (fn === pdfjs.OPS.paintFormXObjectEnd) m = stack.pop() || m;
      else if (fn === pdfjs.OPS.constructPath) {
        const data = args?.[1]?.[0];
        if (!data || args[0] === pdfjs.OPS.endPath) return; // endPath = goyn (clip) oo keliya, lama arko
        let px = 0, py = 0, sx = 0, sy = 0;
        for (let k = 0; k < data.length; ) {
          const c = data[k++];
          if (c === 0) { px = sx = data[k++]; py = sy = data[k++]; }
          else if (c === 1) { const x = data[k++], y = data[k++]; seg(px, py, x, y); px = x; py = y; }
          else if (c === 2) { k += 4; px = data[k++]; py = data[k++]; }
          else if (c === 3) { k += 2; px = data[k++]; py = data[k++]; }
          else if (c === 4) { seg(px, py, sx, sy); px = sx; py = sy; }
          else break;
        }
      }
    });

    // kala saar shaxaha boggan: xariiqyada is taabanaya ayaa hal shax ah (xadka bogga waa gooni)
    const pageH = page.view[3] - page.view[1];
    const noFrame = V.filter((v) => v.b - v.a < pageH * 0.85); // ka saar xadka qurxinta bogga
    if (noFrame.length >= 3) V.splice(0, V.length, ...noFrame);
    const segs = [...H.map((g) => ({ h: true, g })), ...V.map((g) => ({ h: false, g }))].slice(0, 4000);
    const root = segs.map((_, i) => i);
    const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
    const T = 3;
    segs.forEach((p, i) => {
      for (let j = i + 1; j < segs.length; j++) {
        const q = segs[j];
        const touch =
          p.h !== q.h
            ? p.g.at >= q.g.a - T && p.g.at <= q.g.b + T && q.g.at >= p.g.a - T && q.g.at <= p.g.b + T
            : Math.abs(p.g.at - q.g.at) < T && p.g.a <= q.g.b + T && q.g.a <= p.g.b + T;
        if (touch) root[find(i)] = find(j);
      }
    });
    const parts = new Map<number, { H: Seg[]; V: Seg[] }>();
    segs.forEach((p, i) => {
      const k = find(i);
      if (!parts.has(k)) parts.set(k, { H: [], V: [] });
      parts.get(k)![p.h ? 'H' : 'V'].push(p.g);
    });
    const bands = [...parts.values()]
      .filter((g) => g.H.length >= 3 && g.V.length >= 3)
      .map((g) => ({ ...g, lo: Math.min(...g.H.map((h) => h.at)), hi: Math.max(...g.H.map((h) => h.at)) }));
    let prevLo = Infinity;
    bands.sort((a, b) => b.hi - a.hi).forEach((g) => {
      const ys = cluster(g.H.map((h) => h.at)).reverse();
      const xs = cluster(g.V.map((s) => s.at));
      if (ys.length < 3 || xs.length < 3) return;
      const inside = texts.filter((t) => t.y < g.hi + 2 && t.y > g.lo - 2 && t.x > xs[0] - 2 && t.x < xs[xs.length - 1] + 2);
      const above = texts.filter((t) => t.y >= g.hi && t.y < prevLo && tidy(t.s));
      const lowest = above.length ? Math.min(...above.map((t) => t.y)) : 0;
      const title = tidy(joinText(above.filter((t) => t.y - lowest < 6)));
      prevLo = g.lo;
      const bandsY = ys.slice(0, -1).map((top, r) => ({ top, bottom: ys[r + 1] }));
      const wallsAt = (r: number) => {
        const mid = (bandsY[r].top + bandsY[r].bottom) / 2;
        return cluster(g.V.filter((s) => s.a <= mid && s.b >= mid).map((s) => s.at));
      };
      const inBox = (r: number, x0: number, x1: number) =>
        joinText(inside.filter((t) => t.x >= x0 && t.x < x1 && t.y + t.h * 0.3 < bandsY[r].top && t.y + t.h * 0.3 >= bandsY[r].bottom));
      const boxes = (w: number[]) => w.slice(0, -1).map((x0, i) => [x0, w[i + 1]] as const);
      const isHead = (r: number) => {
        const cells = boxes(wallsAt(r)).map(([x0, x1]) => inBox(r, x0, x1));
        return cells.filter((c) => periodOf(c)).length >= 2 || cells.filter((c) => dayOf(c)).length >= 2;
      };
      const headRow = bandsY.findIndex((_, r) => isHead(r));
      const hasHead = headRow >= 0;
      // tiirarka madaxa ayaa go'aamiya xiisadda; shax socota waxay isticmaashaa tiirarkii bogga hore
      const sameWidth = lastCols.length > 2 && Math.abs(lastCols[lastCols.length - 1] - lastCols[0] - (xs[xs.length - 1] - xs[0])) < 12;
      const shift = xs[0] - (lastCols[0] || 0);
      const cols = hasHead ? wallsAt(headRow) : sameWidth ? lastCols.map((x) => x + shift) : xs;
      const rows = bandsY.map((_, r) => {
        const cells = boxes(wallsAt(r));
        return boxes(cols).map(([h0, h1]) => {
          const hit = cells.find(([x0, x1]) => Math.min(x1, h1) - Math.max(x0, h0) >= 0.6 * (h1 - h0));
          return hit ? inBox(r, hit[0], hit[1]) : '';
        });
      });
      const prev = tables[tables.length - 1];
      if (hasHead) lastCols = cols;
      if (!hasHead && prev && prev.rows[0]?.length === rows[0]?.length) {
        // shax bogga hore ka soo socota; safka koowaad wuxuu noqon karaa hadhaaga safkii hore
        if (!rows[0].some((c) => dayOf(c))) {
          const tail = rows.shift()!;
          const end = prev.rows[prev.rows.length - 1];
          tail.forEach((c, i) => { if (tidy(c)) end[i] = `${end[i]}\n${c}`; });
        }
        prev.rows.push(...rows);
      } else tables.push({ title, rows });
    });
  }
  return { tables, text: all };
}

// ---------------------------------------------------------------- Excel / CSV
function readWorkbook(wb: XLSX.WorkBook): RawTable[] {
  return wb.SheetNames.map((name) => ({
    title: name,
    rows: (XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: '' }) as unknown[][]).map((r) => r.map((c) => String(c ?? ''))),
  }));
}

export async function readTimetableFile(file: File): Promise<ParsedTable[]> {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  let tables: RawTable[] = [];
  let text = '';
  if (ext === 'docx') ({ tables, text } = await readDocx(await file.arrayBuffer()));
  else if (ext === 'pdf') {
    ({ tables, text } = await readPdf(await file.arrayBuffer()));
    if (!tidy(text)) throw new Error('PDF-kan waa sawir (scan), qoraal kuma jiro. Isticmaal Word ama Excel-ka asalka ah.');
  } else if (ext === 'xlsx' || ext === 'xls') tables = readWorkbook(XLSX.read(await file.arrayBuffer(), { type: 'array' }));
  else if (ext === 'csv' || ext === 'txt') tables = readWorkbook(XLSX.read(await file.text(), { type: 'string', raw: true }));
  else if (ext === 'doc') throw new Error('Waa Word-kii hore (.doc). Word ku fur, ku keydi .docx, kaddibna soo geli.');
  else throw new Error('Faylkan lama taageero. Isticmaal PDF, Excel (.xlsx) ama Word (.docx).');
  const out = tablesToTimetables(tables, file.name, text);
  if (!out.length) throw new Error('Shax jadwal ah lagama helin faylka. Waa in ay leedahay maalmaha iyo xiisadaha (1aad, 2aad…).');
  return out;
}

// ---------------------------------------------------------------- isku-aadinta
const features = (s: string) => {
  const t = normText(s);
  const nums = new Set<number>();
  ORDINALS.forEach(([w, n]) => t.includes(w) && nums.add(n));
  return {
    text: t,
    kind: /تمهيد|حضانه|روضه|xanaano/.test(t) ? 'kg' : /مستوي|ثانوي|heer/.test(t) ? 'level' : 'grade',
    nums,
  };
};

/** Fasallada shaxdu tilmaamayso (shax "الصف الثاني والثالث" laba fasal ayay noqon kartaa) */
export function guessClasses(table: ParsedTable, classes: SchoolClass[]): string[] {
  const t = normText(table.title);
  const byId = classes.filter((c) => c.id.length > 3 && t.includes(normText(c.id)));
  if (byId.length) return [byId.sort((a, b) => b.id.length - a.id.length)[0].id];
  const pool = classes.filter((c) => !table.shiftHint || (c.shift || 'Subax') === table.shiftHint);
  const f = features(table.title);
  const hits = pool.filter((c) => {
    const k = features(c.name);
    if (f.kind !== k.kind) return false;
    if (k.kind === 'kg') return true;
    return k.nums.size > 0 && [...k.nums].every((n) => f.nums.has(n));
  });
  if (f.kind === 'kg') return hits.slice(0, 1).map((c) => c.id);
  // isla fasalka laba jeer (A/B ama wiilal): ha qiyaasin, isticmaaluhu ha doorto
  const perNum = new Map<string, SchoolClass[]>();
  hits.forEach((c) => {
    const k = [...features(c.name).nums].join();
    perNum.set(k, [...(perNum.get(k) || []), c]);
  });
  return [...perNum.values()].filter((l) => l.length === 1).map((l) => l[0].id);
}

const distance = (a: string, b: string) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
};
const ALIASES: Record<string, string> = { suldaan: 'سلطان', caynaanshe: 'عينانشي', umul: 'أم', umulkhayr: 'أم خير', khayr: 'خير' };

function nameScore(raw: string, fullName: string, arabicName = ''): number {
  const q = normText(raw).replace(/^(الشيخ|شيخ|sheikh|shiikh)/, '');
  if (!q) return 0;
  const words = fullName.trim().split(/\s+/);
  const forms = [
    words.map((w) => normText(w)),
    words.map((w) => normText(ALIASES[w.toLowerCase()] || somaliNameToArabic(w) || '')),
    arabicName.trim().split(/\s+/).map(normText),
  ];
  let best = 0;
  forms.forEach((p) => {
    const parts = p.filter(Boolean);
    if (!parts.length) return;
    const full = parts.join('');
    if (full === q) best = Math.max(best, 120);
    else if (parts[0] === q) best = Math.max(best, 100);
    else if (q.length > parts[0].length && q.startsWith(parts[0]) && full.startsWith(q)) best = Math.max(best, 110);
    else if (parts[parts.length - 1] === q) best = Math.max(best, 60);
    else if (parts.includes(q)) best = Math.max(best, 40);
    else if (q.length >= 4 && q[0] === parts[0][0] && distance(parts[0], q) <= (q.length >= 6 ? 2 : 1)) best = Math.max(best, 50);
  });
  return best;
}

/** id macallin, ama magac diiwaanka ka baxsan (tusaale maamulaha), ama faaruq haddii la hubin waayo */
export function guessTeacher(raw: string, teachers: Teacher[], otherNames: string[]): { teacherId: string; teacherName: string } {
  const none = { teacherId: '', teacherName: raw };
  if (!tidy(raw)) return { teacherId: '', teacherName: '' };
  const byId = teachers.find((t) => t.id.toLowerCase() === raw.trim().toLowerCase());
  if (byId) return { teacherId: byId.id, teacherName: '' };
  const all = [
    ...teachers.map((t) => ({ teacherId: t.id, teacherName: '', score: nameScore(raw, t.fullName, t.arabicName) })),
    ...otherNames.map((n) => ({ teacherId: '', teacherName: n, score: nameScore(raw, n) })),
  ].sort((a, b) => b.score - a.score);
  if (!all[0]?.score || all[0].score === all[1]?.score) return none;
  return { teacherId: all[0].teacherId, teacherName: all[0].teacherName };
}
