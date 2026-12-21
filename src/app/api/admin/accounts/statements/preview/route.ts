import { NextRequest, NextResponse } from 'next/server';
import { previewStatement } from '@/lib/courier-statements';
import { canManage, failure, forbidden } from '../../_shared';
import { readUpload } from '../_file';

export const maxDuration = 60;
/** Reads and matches the PDF. Saves nothing. */
export async function POST(request: NextRequest) {
  if (!(await canManage())) return forbidden();
  try {
    const { courierId, parsed } = await readUpload(await request.formData().catch(() => null));
    return NextResponse.json(await previewStatement(courierId, parsed));
  } catch (error) { return failure(error, 'ما انقرا الكشف.'); }
}
