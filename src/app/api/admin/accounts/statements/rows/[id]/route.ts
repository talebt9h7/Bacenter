import { NextRequest, NextResponse } from 'next/server';
import { resolveRow, type RowAction } from '@/lib/courier-statements';
import { logActivity } from '@/lib/orders';
import { bad, canManage, failure, forbidden } from '../../../_shared';

type Context = { params: Promise<{ id: string }> };
export async function PATCH(request: NextRequest, { params }: Context) {
  if (!(await canManage())) return forbidden();
  const id = Number((await params).id), body = await request.json().catch(() => ({}));
  if (!Number.isInteger(id)) return bad('الوصل غير موجود.');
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
