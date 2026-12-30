'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

/** Pieces shared by the marketing pages. */
export const STATUS: Record<string, { ar: string; en: string; tone: string }> = {
  draft: { ar: 'مسودة', en: 'Draft', tone: '' }, review: { ar: 'عند Meta للمراجعة', en: 'In review', tone: 'wait' }, rejected: { ar: 'مرفوضة', en: 'Rejected', tone: 'bad' }, ready: { ar: 'جاهزة للإرسال', en: 'Ready', tone: 'ok' }, scheduled: { ar: 'مجدولة', en: 'Scheduled', tone: 'info' },
  sending: { ar: 'تنرسل هسه', en: 'Sending', tone: 'info' }, paused: { ar: 'موقوفة مؤقتاً', en: 'Paused', tone: 'bad' }, done: { ar: 'خلصت', en: 'Finished', tone: 'ok' }, stopped: { ar: 'انلغت', en: 'Stopped', tone: '' },
};
export function CampaignStatus({ status, ar }: { status: string; ar: boolean }) { const s = STATUS[status] ?? STATUS.draft; return <span className={`mk-status${s.tone ? ` tone-${s.tone}` : ''}`}>{ar ? s.ar : s.en}</span>; }
export function MarketingTabs({ tab, ar }: { tab: 'home' | 'audience'; ar: boolean }) {
  return <div className="wa-tabbar"><nav className="admin-segmented wa-tabs" aria-label={ar ? 'أقسام التسويق' : 'Marketing pages'}><Link href="/admin/marketing" className={tab === 'home' ? 'active' : ''}>{ar ? 'الحملات' : 'Campaigns'}</Link><Link href="/admin/marketing/audience" className={tab === 'audience' ? 'active' : ''}>{ar ? 'الجمهور والموافقات' : 'Audience & permission'}</Link></nav></div>;
}
export function Notice({ tone, children }: { tone: 'warn' | 'bad' | 'info'; children: ReactNode }) { return <div className={`wa-notice tone-${tone}`} role="status"><AlertTriangle size={17} aria-hidden="true" /><p>{children}</p></div>; }
const zone = { timeZone: 'Asia/Baghdad' } as const;
export const moment = (iso: string, ar: boolean) => new Date(iso).toLocaleString(ar ? 'ar-IQ-u-nu-latn' : 'en-GB', { ...zone, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
export const shortDay = (iso: string, ar: boolean) => new Date(iso).toLocaleDateString(ar ? 'ar-IQ-u-nu-latn' : 'en-GB', { ...zone, day: 'numeric', month: 'short' });
/** Arabic counts people as: شخص واحد، شخصين، 3 أشخاص، 11 شخص. */
export const peopleAr = (n: number) => (n === 0 ? 'ولا شخص' : n === 1 ? 'شخص واحد' : n === 2 ? 'شخصين' : n <= 10 ? `${n} أشخاص` : `${n.toLocaleString('en-US')} شخص`);
export const people = (n: number, ar: boolean) => (ar ? peopleAr(n) : `${n.toLocaleString('en-US')} ${n === 1 ? 'person' : 'people'}`);
export const ordersText = (n: number, ar: boolean) => (ar ? (n === 0 ? 'ولا طلب' : n === 1 ? 'طلب واحد' : n === 2 ? 'طلبين' : n <= 10 ? `${n} طلبات` : `${n} طلب`) : `${n} ${n === 1 ? 'order' : 'orders'}`);
