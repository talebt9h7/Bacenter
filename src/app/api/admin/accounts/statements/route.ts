import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSection } from '@/lib/admin-auth';
import { confirmStatement, searchStatements } from '@/lib/courier-statements';
import { isMoneyAccount } from '@/lib/accounts-rules';
import { logActivity } from '@/lib/orders';
import { bad, canManage, day, failure, forbidden, iqd } from '../_shared';
import { readUpload } from './_file';

export const maxDuration = 60;
/** Search across every saved statement. */
export async function GET(request: NextRequest) {
  if (!(await requireAdminSection('finance', 'view'))) return forbidden();
  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 80);
  return NextResponse.json(q ? await searchStatements(q) : { total: 0, rows: [], orders: [] });
}

/** Saves a reviewed statement. The PDF is read again here, so amounts never come from the browser. */
export async function POST(request: NextRequest) {
  if (!(await canManage())) return forbidden();
  const form = await request.formData().catch(() => null);
  const text = (key: string) => { const v = form?.get(key); return typeof v === 'string' ? v.trim() : ''; };
  const receivedIqd = text('receivedIqd') === '' ? NaN : iqd(text('receivedIqd')), account = text('account'), oldInvoiceId = Number(text('oldInvoiceId'));
  if (!Number.isFinite(receivedIqd) || receivedIqd < 0) return bad('اكتب المبلغ اللي استلمته.');
  if (!isMoneyAccount(account) || account === 'qaseh') return bad('اختر وين دخلت الفلوس: الصندوق أو الماستر.');
  try {
    const { courierId, parsed, fileName } = await readUpload(form);
    const result = await confirmStatement(parsed, { courierId, digest: text('digest'), receivedIqd, account, settledAt: day(text('settledAt')), note: text('note').slice(0, 300) || null, fileName, oldInvoiceId: Number.isInteger(oldInvoiceId) && oldInvoiceId > 0 ? oldInvoiceId : null });
    await logActivity('create', 'settlement', result.settlementId, `كشف PDF ${parsed.statementNo} · ${result.matched} مطابق · ${result.review} مراجعة · صافي ${parsed.net} · مستلم ${receivedIqd} · ${account}`);
    return NextResponse.json(result, { status: 201 });
  } catch (error) { return failure(error, 'ما انحفظ الكشف.'); }
}
