import { NextRequest, NextResponse } from 'next/server';
import { editRow, lineDetail, resolveRow, type LineEdit, type RowAction } from '@/lib/courier-statements';
import { logActivity } from '@/lib/orders';
import { requireAdminSection } from '@/lib/admin-auth';
import { normalizeIraqPhone } from '@/lib/iraq';
import { bad, canManage, failure, forbidden } from '../../../_shared';

type Context = { params: Promise<{ id: string }> };

/** One line with its order, for the details window. */
export async function GET(_request: NextRequest, { params }: Context) {
  if (!(await requireAdminSection('finance', 'view'))) return forbidden();
  const id = Number((await params).id);
  const line = Number.isInteger(id) ? await lineDetail(id) : null;
  return line ? NextResponse.json(line) : bad('الوصل غير موجود.');
}

/** Checks a correction typed by the owner; returns the message to show when something is wrong. */
function readEdit(body: Record<string, unknown>): LineEdit | string {
  const money = (v: unknown) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 100_000_000 ? Number(v) : null;
  const text = (v: unknown, max: number) => typeof v === 'string' ? v.trim().slice(0, max) : '';
  const amount = money(body.amount), fee = money(body.fee), waybill = text(body.waybill, 30), phone = normalizeIraqPhone(text(body.phone, 30));
  if (amount === null) return 'اكتب المبلغ رقم صحيح.';
  if (fee === null) return 'اكتب الأجور رقم صحيح.';
  if (!/^\d{6,20}$/.test(waybill)) return 'رقم الوصل لازم يكون أرقام بس.';
  if (!/^07\d{9}$/.test(phone)) return 'رقم الهاتف لازم يكون 11 رقم ويبدي بـ 07.';
  const then = body.then === 'accept' || body.then === 'system' || body.then === 'ignore' ? body.then : 'review';
  return { amount, fee, waybill, phone, governorate: text(body.governorate, 60), note: text(body.note, 300), reference: text(body.reference, 40), then };
}
export async function PATCH(request: NextRequest, { params }: Context) {
  if (!(await canManage())) return forbidden();
  const id = Number((await params).id), body = await request.json().catch(() => ({}));
  if (!Number.isInteger(id)) return bad('الوصل غير موجود.');
  if (body.action === 'edit') {
    const edit = readEdit(body);
    if (typeof edit === 'string') return bad(edit);
    try {
      const { changed, ...result } = await editRow(id, edit);
      await logActivity('update', 'settlement', id, `تعديل وصل ${edit.waybill} · ${changed.join(' · ')} · ${result.message}`);
      return NextResponse.json(result);
    } catch (error) { return failure(error, 'ما انحفظ التعديل.'); }
  }
  let input: RowAction;
  if (body.action === 'link') { if (typeof body.reference !== 'string' || !body.reference.trim()) return bad('اكتب رقم الطلب.'); input = { action: 'link', reference: body.reference.slice(0, 40) }; }
  else if (body.action === 'recheck' || body.action === 'accept' || body.action === 'system' || body.action === 'ignore' || body.action === 'reopen') input = { action: body.action };
  else return bad('إجراء غير معروف.');
  try {
    const result = await resolveRow(id, input);
    if (result.resolved) await logActivity('update', 'settlement', id, `وصل كشف · ${input.action} · ${result.message}`);
    return NextResponse.json(result);
  } catch (error) { return failure(error, 'ما انحفظ التغيير.'); }
}
