import { AccountsError } from '@/lib/accounts';
import { parseStatementPdf, StatementError } from '@/lib/courier-statement';

const MAX = 4 * 1024 * 1024;
export async function readUpload(form: FormData | null) {
  const file = form?.get('file');
  const courierId = Number(form?.get('courierId'));
  if (!(file instanceof File) || !file.size) throw new AccountsError('اختر ملف الكشف.');
  if (file.size > MAX) throw new AccountsError('الملف أكبر من 4 ميغابايت.');
  if (!Number.isInteger(courierId) || courierId <= 0) throw new AccountsError('اختر شركة التوصيل.');
  try { return { courierId, fileName: file.name.slice(0, 200), parsed: await parseStatementPdf(new Uint8Array(await file.arrayBuffer())) }; }
  catch (error) { if (error instanceof StatementError) throw new AccountsError(error.message); throw error; }
}
