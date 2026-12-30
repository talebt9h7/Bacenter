'use client';
import Link from '@/components/link';
import type { ReactNode } from 'react';
import { AlertTriangle, ChevronLeft, type LucideIcon } from 'lucide-react';

/** Pieces shared by the marketing pages. */
export const STATUS: Record<string, { ar: string; en: string; tone: string }> = {
  draft: { ar: 'مسودة', en: 'Draft', tone: '' }, review: { ar: 'عند Meta للمراجعة', en: 'In review', tone: 'wait' }, rejected: { ar: 'مرفوضة', en: 'Rejected', tone: 'bad' }, ready: { ar: 'جاهزة للإرسال', en: 'Ready', tone: 'ok' }, scheduled: { ar: 'مجدولة', en: 'Scheduled', tone: 'info' },
  sending: { ar: 'تنرسل هسه', en: 'Sending', tone: 'info' }, paused: { ar: 'موقوفة مؤقتاً', en: 'Paused', tone: 'bad' }, done: { ar: 'خلصت', en: 'Finished', tone: 'ok' }, stopped: { ar: 'انلغت', en: 'Stopped', tone: '' },
};
export function CampaignStatus({ status, ar }: { status: string; ar: boolean }) { const s = STATUS[status] ?? STATUS.draft; return <span className={`mk-status${s.tone ? ` tone-${s.tone}` : ''}`}>{ar ? s.ar : s.en}</span>; }
/** A topic: rose icon, title, one line of explanation, then its content. */
export function Section({ icon: Icon, title, text, action, className = '', children }: { icon: LucideIcon; title: string; text?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return <section className={`mks-card ${className}`}><header className="mks-head"><span className="mks-tile" aria-hidden="true"><Icon size={18} /></span><div><h2>{title}</h2>{text && <p>{text}</p>}</div>{action && <div className="mks-head-action">{action}</div>}</header>{children}</section>;
}
/** One line of a list: icon, name and explanation, and what matters about it at the far end. A line with href opens a page. */
export function Row({ icon: Icon, title, text, href, children }: { icon: LucideIcon; title: ReactNode; text?: ReactNode; href?: string; children?: ReactNode }) {
  const inner = <><Icon size={18} className="mks-row-icon" aria-hidden="true" /><span className="mks-row-text"><b>{title}</b>{text && <small>{text}</small>}</span>{children && <span className="mks-row-end">{children}</span>}{href && <ChevronLeft size={17} className="mks-chevron" aria-hidden="true" />}</>;
  return <li>{href ? <Link href={href} className="mks-row">{inner}</Link> : <div className="mks-row">{inner}</div>}</li>;
}
export function Notice({ tone, children }: { tone: 'warn' | 'bad' | 'info'; children: ReactNode }) { return <div className={`wa-notice tone-${tone}`} role="status"><AlertTriangle size={17} aria-hidden="true" /><p>{children}</p></div>; }
const zone = { timeZone: 'Asia/Baghdad' } as const;
export const moment = (iso: string, ar: boolean) => new Date(iso).toLocaleString(ar ? 'ar-IQ-u-nu-latn' : 'en-GB', { ...zone, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
export const shortDay = (iso: string, ar: boolean) => new Date(iso).toLocaleDateString(ar ? 'ar-IQ-u-nu-latn' : 'en-GB', { ...zone, day: 'numeric', month: 'short' });
/** Arabic counts people as: شخص واحد، شخصين، 3 أشخاص، 11 شخص. */
export const peopleAr = (n: number) => (n === 0 ? 'ولا شخص' : n === 1 ? 'شخص واحد' : n === 2 ? 'شخصين' : n <= 10 ? `${n} أشخاص` : `${n.toLocaleString('en-US')} شخص`);
export const people = (n: number, ar: boolean) => (ar ? peopleAr(n) : `${n.toLocaleString('en-US')} ${n === 1 ? 'person' : 'people'}`);
export const ordersText = (n: number, ar: boolean) => (ar ? (n === 0 ? 'ولا طلب' : n === 1 ? 'طلب واحد' : n === 2 ? 'طلبين' : n <= 10 ? `${n} طلبات` : `${n} طلب`) : `${n} ${n === 1 ? 'order' : 'orders'}`);
