import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { settings } from '@/db/schema';
import { numberFormat } from '@/lib/number-format';
import { freeShippingFrom, getActiveZones, getContentPage, getSettings } from '@/lib/settings';
import { readReplies, type QuickReply } from './reply-text';
import { daysText } from './rules';

const KEY = 'whatsappReplies';
const iqd = (n: number) => `${numberFormat('en-US').format(n)} د.ع`;
export async function loadReplies() { const [row] = await db.select().from(settings).where(eq(settings.key, KEY)); return readReplies(row?.value); }
export async function saveReplies(value: unknown) {
  const list = readReplies(value);
  await db.insert(settings).values({ key: KEY, value: list, updatedAt: new Date() }).onConflictDoUpdate({ target: settings.key, set: { value: list, updatedAt: new Date() } });
  return list;
}
/** Ready texts written from the shop's own settings, so a suggested answer never promises something the shop does not. */
export async function suggestedReplies(): Promise<QuickReply[]> {
  const [zones, all, warranty] = await Promise.all([getActiveZones(), getSettings(), getContentPage('warranty')]), out: QuickReply[] = [];
  if (zones.length) {
    const rates = zones.map(z => z.rate), low = Math.min(...rates), high = Math.max(...rates), free = freeShippingFrom(all);
    out.push({ id: 'delivery', title: 'التوصيل', text: `هلا {الاسم}، نوصل ${zones.length === 18 ? 'لكل محافظات العراق' : `إلى ${zones.map(z => z.nameAr).join('، ')}`} خلال ${daysText(Math.min(...zones.map(z => z.minDays)), Math.max(...zones.map(z => z.maxDays)))}. أجور التوصيل ${low === high ? iqd(low) : `من ${iqd(low)} إلى ${iqd(high)} حسب المحافظة`}${free ? `، ومجاني للطلبات من ${iqd(free)} وفوق` : ''}.` });
  }
  if (all.codEnabled) out.push({ id: 'payment', title: 'الدفع', text: 'الدفع نقداً عند الاستلام: تدفع للمندوب من يوصلك الطلب.' });
  const w = warranty as { titleAr?: string } | null;
  if (w?.titleAr && /[\u0621-\u064a]/.test(w.titleAr)) out.push({ id: 'warranty', title: 'الضمان', text: `${w.titleAr}. إذا صارت مشكلة بالقطعة ابعثلنا صورتها هنا.` });
  out.push({ id: 'order', title: 'معلومات الطلب', text: 'حتى نثبت الطلب نحتاج: الاسم الكامل، رقم الهاتف، المحافظة، العنوان مع أقرب نقطة دالة.' });
  out.push({ id: 'thanks', title: 'شكر', text: 'شكراً {الاسم}، إذا تحتاج أي شي ثاني اكتبلنا هنا.' });
  return out;
}
