/**
 * Reads a delivery company's PDF statement and matches its waybills to store orders.
 * Pure functions: no database access here (see courier-statements.ts).
 */
import { normalizeIraqPhone } from './iraq';

export type StatementRow = { serial: number; waybill: string; phone: string; governorate: string; date: string; amount: number; oldAmount: number | null; fee: number; note: string };
export type ParsedStatement = { statementNo: string; statementAt: string; rows: StatementRow[]; gross: number; fees: number; net: number };
export class StatementError extends Error {}

type Piece = { x: number; y: number; w: number; s: string };
/** Table columns by the horizontal middle of each text piece (A4, 595pt wide). */
const COLUMNS = { date: [0, 63], note: [63, 163], fee: [163, 214], old: [214, 266], amount: [266, 317], phone: [317, 377], waybill: [377, 462], region: [462, 512], governorate: [512, 562], serial: [562, 595] } as const;
type Column = keyof typeof COLUMNS;

// The PDF stores some letter pairs as one glyph that comes out in reverse order.
const fixLigatures = (s: string) => s.normalize('NFKC').replace(/عرصا/g, 'عصرا').replace(/البرصة/g, 'البصرة').replace(/دياىل/g, 'ديالى').replace(/للكرس/g, 'للكسر').replace(/النارصية/g, 'الناصرية').replace(/\s+/g, ' ').trim();
const int = (s: string) => { const digits = s.replace(/[^\d]/g, ''); return digits ? Number(digits) : NaN; };

export async function parseStatementPdf(bytes: Uint8Array): Promise<ParsedStatement> {
  const { getDocumentProxy } = await import('unpdf');
  let pages: Piece[][];
  try {
    const pdf = await getDocumentProxy(bytes);
    if (pdf.numPages > 200) throw new StatementError('الملف أكبر من كشف توصيل عادي.');
    pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      pages.push(content.items.flatMap(item => 'str' in item && item.str.trim() ? [{ x: item.transform[4], y: item.transform[5], w: item.width, s: item.str.trim() }] : []));
    }
  } catch (error) {
    if (error instanceof StatementError) throw error;
    throw new StatementError('ما انفتح الملف. ارفع ملف PDF مثل ما وصلك من الشركة.');
  }
  return readStatement(pages);
}

export function readStatement(pages: Piece[][]): ParsedStatement {
  const head = (pages[0] ?? []).map(p => p.s.normalize('NFKC'));
  const find = (pattern: RegExp) => { for (const s of head) { const m = s.match(pattern); if (m) return m; } return null; };
  const no = find(/^(\d{14,20})$/), at = find(/(\d{2}):(\d{2}):(\d{2})\s+(\d{2})-(\d{2})-(\d{4})/);
  const count = find(/الوصولات\s*:\s*([\d,]+)/), total = find(/المبلغ الك.*?:\s*(-?[\d,]+)/);
  if (!no || !at || !count || !total) throw new StatementError('هذا مو كشف مالي من شركة التوصيل، أو شكل الكشف تغيّر.');

  const rows: StatementRow[] = [];
  for (const page of pages) {
    const inColumn = (p: Piece, c: Column) => { const mid = p.x + p.w / 2; return mid >= COLUMNS[c][0] && mid < COLUMNS[c][1]; };
    const anchors = page.filter(p => inColumn(p, 'waybill') && /^\d{12,18}$/.test(p.s)).sort((a, b) => b.y - a.y);
    anchors.forEach((anchor, i) => {
      const bottom = anchors[i + 1]?.y ?? 0;
      const cell = (c: Column) => page.filter(p => inColumn(p, c) && Math.abs(p.y - anchor.y) < 3).map(p => p.s).join(' ');
      const note = page.filter(p => inColumn(p, 'note') && p.y <= anchor.y + 3 && p.y > bottom + 3).sort((a, b) => b.y - a.y || b.x - a.x).map(p => p.s).join(' ');
      const date = cell('date').match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? '';
      const row: StatementRow = { serial: int(cell('serial')), waybill: anchor.s, phone: normalizeIraqPhone(cell('phone')), governorate: fixLigatures(cell('governorate')), date, amount: int(cell('amount')), oldAmount: /\d/.test(cell('old')) ? int(cell('old')) : null, fee: int(cell('fee')), note: fixLigatures(note) };
      if (![row.serial, row.amount, row.fee].every(Number.isFinite) || !date || !/^07\d{9}$/.test(row.phone)) throw new StatementError(`ما انقرا الوصل ${anchor.s} بشكل صحيح. ما انحفظ شي.`);
      rows.push(row);
    });
  }
  rows.sort((a, b) => a.serial - b.serial);
  const gross = rows.reduce((s, r) => s + r.amount, 0), fees = rows.reduce((s, r) => s + r.fee, 0), net = gross - fees;
  // Nothing is accepted unless every line was read and the totals equal the company's own figures.
  if (rows.length !== int(count[1]) || rows.some((r, i) => r.serial !== i + 1)) throw new StatementError(`انقرا ${rows.length} وصل والكشف مكتوب بيه ${count[1]}. ما انحفظ شي.`);
  const printed = (total[1].startsWith('-') ? -1 : 1) * int(total[1]);
  if (net !== printed) throw new StatementError(`مجموع الوصولات بعد الأجور ${net.toLocaleString('en-US')} والكشف مكتوب بيه ${printed.toLocaleString('en-US')}. راجع الشركة، ما انحفظ شي.`);
  const [, hh, mm, ss, dd, mo, yy] = at;
  return { statementNo: no[1], statementAt: new Date(`${yy}-${mo}-${dd}T${hh}:${mm}:${ss}+03:00`).toISOString(), rows, gross, fees, net };
}

export type RowKind = 'match' | 'diff' | 'none' | 'old' | 'dup';
export const rowKindNames: Record<RowKind, string> = { match: 'مطابق', diff: 'مختلف', none: 'ما إله طلب', old: 'سستم قديم', dup: 'مكرر' };
export type MatchOrder = { id: number; reference: string; name: string; phone: string; status: string; paymentMethod: string; totalCents: number; trackingNumber: string | null; createdAt: Date };
export type MatchedRow = StatementRow & { kind: RowKind; reason: string; order: MatchOrder | null };

/** Statuses a waybill on the statement can close: the courier says the order was handed over. */
export const DELIVERABLE = ['confirmed', 'processing', 'shipped', 'delivered'];
const baghdadDay = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400_000;

/** What the company should have collected: the total for cash on delivery, nothing when paid another way. */
export const expectedAmount = (o: Pick<MatchOrder, 'paymentMethod' | 'totalCents'>) => o.paymentMethod === 'cod' ? o.totalCents : 0;

export function compareRow(row: Pick<StatementRow, 'amount'>, o: MatchOrder): { kind: 'match' | 'diff'; reason: string } {
  if (o.status === 'returned') return { kind: 'diff', reason: 'الطلب مسجل راجع بالنظام' };
  if (!DELIVERABLE.includes(o.status)) return { kind: 'diff', reason: o.status === 'cancelled' ? 'الطلب ملغي بالنظام' : 'الطلب بعده ما مؤكد بالنظام' };
  const expected = expectedAmount(o);
  if (row.amount === expected) return { kind: 'match', reason: '' };
  if (o.paymentMethod !== 'cod') return { kind: 'diff', reason: 'الطلب مدفوع مسبقاً والشركة حاسبة عليه مبلغ' };
  return { kind: 'diff', reason: `بالنظام ${expected.toLocaleString('en-US')}` };
}

/**
 * Each waybill gets at most one order: by saved waybill number, else by phone, preferring the same
 * amount and the nearest date. Unmatched waybills from before the first order here belong to the old system.
 */
export function matchStatement(rows: StatementRow[], orders: MatchOrder[], opts: { firstOrderDay: string | null; knownWaybills?: Set<string> }): MatchedRow[] {
  const byPhone = new Map<string, MatchOrder[]>(), byWaybill = new Map<string, MatchOrder>();
  for (const o of orders) {
    const phone = normalizeIraqPhone(o.phone);
    byPhone.set(phone, [...(byPhone.get(phone) ?? []), o]);
    if (o.trackingNumber) byWaybill.set(o.trackingNumber, o);
  }
  const seen = new Set<string>(), duplicate = new Set<number>();
  for (const r of rows) { if (seen.has(r.waybill) || opts.knownWaybills?.has(r.waybill)) duplicate.add(r.serial); seen.add(r.waybill); }
  const pairs: { score: number; serial: number; order: MatchOrder }[] = [];
  for (const r of rows) {
    if (duplicate.has(r.serial)) continue;
    const saved = byWaybill.get(r.waybill);
    if (saved) { pairs.push({ score: -1, serial: r.serial, order: saved }); continue; }
    for (const o of byPhone.get(r.phone) ?? []) {
      const gap = daysApart(baghdadDay(o.createdAt), r.date), same = r.amount === expectedAmount(o), closed = !DELIVERABLE.includes(o.status);
      if (gap > (same && !closed ? 45 : 10)) continue;
      pairs.push({ score: (closed ? 50 : 0) + (same ? 0 : 6) + gap, serial: r.serial, order: o });
    }
  }
  pairs.sort((a, b) => a.score - b.score || a.serial - b.serial || a.order.id - b.order.id);
  const chosen = new Map<number, MatchOrder>(), used = new Set<number>();
  for (const p of pairs) if (!chosen.has(p.serial) && !used.has(p.order.id)) { chosen.set(p.serial, p.order); used.add(p.order.id); }
  return rows.map(r => {
    if (duplicate.has(r.serial)) return { ...r, kind: 'dup', reason: 'رقم الوصل موجود بكشف سابق', order: null };
    const order = chosen.get(r.serial) ?? null;
    if (order) return { ...r, ...compareRow(r, order), order };
    if (opts.firstOrderDay && r.date < opts.firstOrderDay) return { ...r, kind: 'old', reason: '', order: null };
    return { ...r, kind: 'none', reason: r.note.includes('تبديل') ? 'تبديل' : '', order: null };
  });
}
