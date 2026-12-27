import { normalizeIraqPhone } from './iraq';
import { normalizeSearch } from './search-text';

export type SearchableLine = {
  settlementId?: number | null; statementNo?: string | null; waybill?: string | null; phone?: string | null; orderPhone?: string | null; reference?: string | null; orderName?: string | null;
  governorate?: string | null; note?: string | null; reason?: string | null; amount?: number | null; oldAmount?: number | null; orderTotal?: number | null; original?: { amount?: number; waybill?: string; phone?: string } | null;
};

/**
 * Finds statement lines by anything the owner has at hand: waybill or phone (whole, or its last digits),
 * order number, customer, governorate, statement number, or an amount ("132,000" or just "132").
 * Every word has to match.
 */
export function lineSearch(query: string): (line: SearchableLine) => boolean {
  let q = normalizeSearch(query).replace(/(\d)[,،٬](?=\d{3})/g, '$1');
  if (/^[+\d\s()-]+$/.test(q)) q = q.replace(/[\s()-]/g, '');
  const words = q.split(' ').filter(Boolean);
  return line => words.every(word => {
    const digits = /^\+?\d+$/.test(word) ? (word.length >= 12 ? normalizeIraqPhone(word) : word) : '';
    if (!digits) return normalizeSearch([line.reference, line.orderName, line.governorate, line.note, line.reason, 'كشف'].filter(Boolean).join(' ')).includes(word);
    const value = Number(digits);
    if (!digits.startsWith('0') && [line.amount, line.oldAmount, line.orderTotal, line.original?.amount].some(a => a != null && a > 0 && (a === value || (value < 1000 && a === value * 1000)))) return true;
    if (digits.length <= 3) return value === line.settlementId;
    return [line.waybill, line.original?.waybill, line.statementNo, line.phone, line.original?.phone, line.orderPhone && normalizeIraqPhone(line.orderPhone)].some(v => !!v && (digits.length >= 7 ? v.includes(digits) : v.endsWith(digits)))
      || !!line.reference && line.reference.toLowerCase().includes(digits);
  });
}
