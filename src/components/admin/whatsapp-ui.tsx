'use client';
import { AlertCircle, Ban, Check, CheckCheck, Clock } from 'lucide-react';
import type { MessageRow } from '@/lib/whatsapp/data';

/** Small pieces shared by the WhatsApp pages and the order page. */
export const EVENT_AR: Record<string, [string, string]> = { order_received: ['استلام الطلب', 'Order received'], order_confirmed: ['تأكيد الطلب', 'Order confirmed'], order_shipped: ['شحن الطلب', 'Order shipped'], order_delivered: ['تسليم الطلب', 'Order delivered'], order_cancelled: ['إلغاء الطلب', 'Order cancelled'], order_paid: ['وصول الدفع', 'Payment received'], back_in_stock: ['توفر قطعة', 'Back in stock'], follow_up: ['متابعة', 'Follow-up'] };
export const eventName = (event: string | null, ar: boolean) => (event && EVENT_AR[event]?.[ar ? 0 : 1]) || (ar ? 'رسالة' : 'Message');
const STATES: Record<string, { ar: string; en: string; tone: string }> = {
  queued: { ar: 'بالانتظار', en: 'Waiting', tone: 'wait' }, sending: { ar: 'جاري الإرسال', en: 'Sending', tone: 'wait' }, accepted: { ar: 'استلمتها Meta', en: 'Taken by Meta', tone: 'sent' }, sent: { ar: 'انرسلت', en: 'Sent', tone: 'sent' },
  delivered: { ar: 'وصلت', en: 'Delivered', tone: 'sent' }, read: { ar: 'انقرت', en: 'Read', tone: 'read' }, failed: { ar: 'فشلت', en: 'Failed', tone: 'bad' }, skipped: { ar: 'ما انرسلت', en: 'Not sent', tone: 'off' }, received: { ar: 'واردة', en: 'Received', tone: 'sent' },
};
export function MessageState({ status, ar, label = false, title }: { status: string; ar: boolean; label?: boolean; title?: string }) {
  const s = STATES[status] ?? STATES.sent, text = ar ? s.ar : s.en;
  const Icon = status === 'failed' ? AlertCircle : status === 'skipped' ? Ban : status === 'queued' || status === 'sending' || status === 'accepted' ? Clock : status === 'sent' ? Check : CheckCheck;
  return <span className={`wa-state tone-${s.tone}`} title={title ?? text}><Icon size={14} aria-hidden="true" />{label ? text : <span className="wa-sr">{text}</span>}</span>;
}
export const clock = (iso: string, ar: boolean) => new Date(iso).toLocaleTimeString(ar ? 'ar-IQ-u-nu-latn' : 'en-GB', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Baghdad' });
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
export function dayName(iso: string, ar: boolean) {
  const d = new Date(iso), key = dayKey(d), now = new Date();
  if (key === dayKey(now)) return ar ? 'اليوم' : 'Today';
  if (key === dayKey(new Date(now.getTime() - 86400e3))) return ar ? 'البارحة' : 'Yesterday';
  return d.toLocaleDateString(ar ? 'ar-IQ-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', timeZone: 'Asia/Baghdad' });
}
export const dayTime = (iso: string, ar: boolean) => `${dayName(iso, ar)} ${clock(iso, ar)}`;
export const placeholder = (m: Pick<MessageRow, 'type' | 'media'>, ar: boolean) => ({ product: ar ? 'قطعة من المتجر' : 'Piece from the shop', image: ar ? 'صورة' : 'Photo', video: ar ? 'فيديو' : 'Video', audio: ar ? 'رسالة صوتية' : 'Voice note', document: ar ? 'ملف' : 'File', sticker: ar ? 'ملصق' : 'Sticker', unsupported: ar ? 'رسالة نوعها ما ينعرض هنا. افتحها من الموبايل.' : 'This kind of message can’t be shown here.' } as Record<string, string>)[m.type] ?? '';
