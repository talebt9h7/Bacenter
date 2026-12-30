'use client';
import Link from '@/components/link';
import { useState } from 'react';
import { AlertTriangle, CheckCheck, LoaderCircle, MessageCircle, MessagesSquare, RotateCcw, Settings, Wallet } from 'lucide-react';
import { useLanguage } from '@/components/language-provider';
import type { ContactRow, LogRow, Overview, Thread } from '@/lib/whatsapp/data';
import type { Mode } from '@/lib/whatsapp/config';
import { api, useFlash } from './ui';
import { Card, fmt, Kpi, PageHero } from './dash-ui';
import { Chats } from './whatsapp-chat';
import { dayTime, eventName, MessageState, placeholder } from './whatsapp-ui';
import './whatsapp.css';

type Props = { tab: 'chats' | 'log'; mode: Mode; connected: boolean; canManage: boolean; canSetup: boolean; overview: Overview; exchangeRate: number; contacts: ContactRow[]; initialThread: Thread | null; log: { rows: LogRow[]; counts: Record<string, number>; state: string; page: number; pages: number } | null };
/** Admin → WhatsApp: conversations with customers and the record of every message the shop sent. */
export function WhatsAppHub(props: Props) {
  const { language } = useLanguage(), ar = language === 'ar', lang = ar ? 'ar' as const : 'en' as const;
  const tt = (en: string, a: string) => (ar ? a : en);
  const { overview: o, mode } = props;
  return <main className={`admin-page dash wa-page${props.tab === 'chats' ? ' is-chats' : ''}`}>
    <PageHero eyebrow={tt('Sales', 'المبيعات')} title={tt('WhatsApp', 'واتساب')} description={tt('Answer customers and follow every order message from one place.', 'رد على الزباين وتابع كل رسالة انرسلت عن الطلبات من مكان واحد.')}
      actions={props.canSetup ? <div className="dash-quick"><Link href="/admin/whatsapp/setup" className="dash-btn"><Settings size={15} /> {tt('Settings', 'الإعدادات')}</Link></div> : null} />
    {!props.connected ? <Notice tone="warn">{tt('The shop’s number is not connected yet, so nothing is sent.', 'رقم المتجر بعده ما مربوط، فما تنرسل أي رسالة.')} {props.canSetup && <Link href="/admin/whatsapp/setup">{tt('Connect it', 'اربطه من الإعدادات')}</Link>}</Notice>
      : o.health ? <Notice tone="bad"><b>{tt('Automatic messages are on hold:', 'الرسائل التلقائية واقفة:')}</b> {o.health.message}. {tt('They continue on their own once it is fixed.', 'تكمل لوحدها من ينحل السبب.')}</Notice>
      : mode === 'off' ? <Notice tone="warn">{tt('Sending is off.', 'الإرسال متوقف.')}</Notice>
      : mode === 'test' ? <Notice tone="info">{tt('Test mode: only your test numbers receive messages.', 'وضع التجربة: الرسائل توصل لأرقام التجربة بس.')}</Notice>
      : o.late > 0 ? <Notice tone="warn">{tt(`${o.late} messages are late.`, `${o.late} رسائل متأخرة عن وقتها.`)}</Notice> : null}
    <div className="wa-tabbar"><nav className="admin-segmented wa-tabs" aria-label={tt('WhatsApp pages', 'أقسام واتساب')}><Link href="/admin/whatsapp" className={props.tab === 'chats' ? 'active' : ''}>{tt('Chats', 'المحادثات')}{o.waiting ? ` (${o.waiting})` : ''}</Link><Link href="/admin/whatsapp?tab=log" className={props.tab === 'log' ? 'active' : ''}>{tt('Message log', 'سجل الرسائل')}{o.failed ? ` · ${o.failed} ${tt('failed', 'فشلت')}` : ''}</Link></nav></div>
    {props.tab === 'log' && <section className="dash-kpis" data-cols="4">
      <Kpi lang={lang} icon={<MessagesSquare size={17} />} tone={o.waiting ? 'danger' : 'success'} label={tt('Unread chats', 'محادثات ما انقرت')} value={o.waiting} />
      <Kpi lang={lang} delay={50} icon={<CheckCheck size={17} />} tone="success" label={tt('Delivered this month', 'وصلت هذا الشهر')} value={o.delivered} note={tt(`of ${fmt(o.sent)} sent · ${fmt(o.read)} read`, `من ${fmt(o.sent)} انرسلت · ${fmt(o.read)} انقرت`)} />
      <Kpi lang={lang} delay={100} icon={<MessageCircle size={17} />} tone="blue" label={tt('Orders confirmed by button', 'طلبات أكدها الزبون بالزر')} value={o.confirmed} />
      <Kpi lang={lang} delay={150} icon={<Wallet size={17} />} tone="gold" label={tt('Estimated cost this month', 'الكلفة التقديرية هذا الشهر')} value={Math.round(o.costUsd * props.exchangeRate)} format={n => `${fmt(n)} د.ع`} note={`$${o.costUsd.toFixed(2)}`} />
    </section>}
    {props.tab === 'log' && props.log ? <Log {...props.log} ar={ar} canManage={props.canManage} /> : <Chats contacts={props.contacts} initialThread={props.initialThread} canManage={props.canManage} sending={mode !== 'off'} ar={ar} />}
  </main>;
}
function Notice({ tone, children }: { tone: 'warn' | 'bad' | 'info'; children: React.ReactNode }) { return <div className={`wa-notice tone-${tone}`} role="status"><AlertTriangle size={17} aria-hidden="true" /><p>{children}</p></div>; }

function Log({ rows: initial, counts, state, page, pages, ar, canManage }: NonNullable<Props['log']> & { ar: boolean; canManage: boolean }) {
  const tt = (en: string, a: string) => (ar ? a : en);
  const [rows, setRows] = useState(initial), [source, setSource] = useState(initial), [busy, setBusy] = useState<number | null>(null);
  if (source !== initial) { setSource(initial); setRows(initial); }
  const { flash, success, fail } = useFlash();
  const tabs: [string, string][] = [['all', tt('All', 'الكل')], ['waiting', tt('Waiting', 'بالانتظار')], ['sent', tt('Sent', 'انرسلت')], ['failed', tt('Failed', 'فشلت')], ['skipped', tt('Not sent', 'ما انرسلت')]];
  async function retry(r: LogRow) {
    setBusy(r.id);
    try { const x = await api<{ status: string }>(`/api/admin/whatsapp/messages/${r.id}`, { method: 'POST' }); setRows(list => list.map(m => m.id === r.id ? { ...m, status: x.status, error: null } : m)); success(tt('Sent again.', 'انرسلت من جديد.')); }
    catch (e) { fail(e); } finally { setBusy(null); }
  }
  return <Card title={tt('Every message the shop sent', 'كل رسالة طلعت من المتجر')} icon={<CheckCheck size={16} />}>{flash}
    <nav className="admin-segmented wa-tabs" aria-label={tt('Filter', 'تصفية')}>{tabs.map(([k, label]) => <Link key={k} href={`/admin/whatsapp?tab=log${k === 'all' ? '' : `&state=${k}`}`} className={state === k ? 'active' : ''}>{label} ({fmt(counts[k] ?? 0)})</Link>)}</nav>
    {!rows.length ? <p className="admin-empty">{tt('Nothing here.', 'ماكو شي هنا.')}</p> : <ul className="wa-log">{rows.map(r => <li key={r.id}>
      <div className="wa-log-who"><Link href={`/admin/whatsapp?chat=${r.contactId}`}>{r.name || r.phone || tt('Customer', 'زبون')}</Link><small dir="ltr">{r.phone}</small></div>
      <div className="wa-log-what"><b>{r.kind === 'event' ? eventName(r.event, ar) : r.kind === 'auto' ? tt('Automatic reply', 'رد تلقائي') : tt('Staff reply', 'رد موظف')}{r.reference && r.orderId && <Link href={`/admin/orders/${r.orderId}`} dir="ltr">{r.reference}</Link>}</b><p>{r.error && ['failed', 'skipped', 'queued'].includes(r.status) ? r.error : r.body || placeholder(r, ar) || (r.status === 'queued' ? tt(`Goes out ${dayTime(r.sendAfter, ar)}`, `تنرسل ${dayTime(r.sendAfter, ar)}`) : '')}</p></div>
      <div className="wa-log-end"><MessageState status={r.status} ar={ar} label /><small>{dayTime(r.at, ar)}</small></div>
      <div className="wa-log-act">{canManage && r.status === 'failed' && <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy !== null} onClick={() => void retry(r)}>{busy === r.id ? <LoaderCircle size={13} className="spin" /> : <RotateCcw size={13} />} {tt('Try again', 'أعد الإرسال')}</button>}</div>
    </li>)}</ul>}
    {pages > 1 && <nav className="admin-pager" aria-label={tt('Pages', 'الصفحات')}>{page > 1 && <Link className="admin-btn admin-btn-ghost admin-btn-sm" href={`/admin/whatsapp?tab=log&state=${state}&page=${page - 1}`}>{tt('Newer', 'الأحدث')}</Link>}<span>{tt(`Page ${page} of ${pages}`, `صفحة ${page} من ${pages}`)}</span>{page < pages && <Link className="admin-btn admin-btn-ghost admin-btn-sm" href={`/admin/whatsapp?tab=log&state=${state}&page=${page + 1}`}>{tt('Older', 'الأقدم')}</Link>}</nav>}
  </Card>;
}
