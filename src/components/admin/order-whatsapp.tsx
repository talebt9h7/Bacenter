'use client';
import Link from '@/components/link';
import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle, MessageCircle, RotateCcw, Send, X } from 'lucide-react';
import { useLanguage } from '@/components/language-provider';
import type { MessageRow } from '@/lib/whatsapp/data';
import { api } from './ui';
import { dayTime, eventName, MessageState } from './whatsapp-ui';
import './whatsapp.css';

type Data = { messages: MessageRow[]; contactId: number | null };
const FOR_STATUS: Record<string, string[]> = { pending: ['order_received'], confirmed: ['order_confirmed'], processing: ['order_confirmed'], shipped: ['order_shipped'], delivered: ['order_delivered'], cancelled: ['order_cancelled'] };
/** Order page: what this customer was sent about the order, whether they read it, and what they answered. */
export function OrderWhatsApp({ orderId, status }: { orderId: number; status: string }) {
  const { language } = useLanguage(), ar = language === 'ar';
  const [data, setData] = useState<Data | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const load = useCallback(() => api<Data>(`/api/admin/whatsapp/orders/${orderId}`).then(setData).catch(() => {}), [orderId]);
  useEffect(() => { void load(); const t = setInterval(() => { if (!document.hidden) void load(); }, 15000); return () => clearInterval(t); }, [load]);
  async function act(job: () => Promise<unknown>) { setBusy(true); setError(''); try { await job(); } catch (e) { setError(e instanceof Error ? e.message : ''); } finally { await load(); setBusy(false); } }
  if (!data) return null;
  const events = FOR_STATUS[status] ?? [], sentAlready = (e: string) => data.messages.some(m => m.event === e && ['accepted', 'sent', 'delivered', 'read'].includes(m.status));
  return <section className="admin-card wa-order">
    <div className="admin-card-heading"><h2><MessageCircle size={17} /> {ar ? 'واتساب' : 'WhatsApp'}</h2>{data.contactId && <Link className="admin-link" href={`/admin/whatsapp?chat=${data.contactId}`}>{ar ? 'المحادثة' : 'Open chat'}</Link>}</div>
    {error && <p className="wa-error" role="alert">{error}</p>}
    {data.messages.length === 0 && <p className="wa-hint">{ar ? 'ما انرسلت رسالة عن هذا الطلب.' : 'No message was sent about this order.'}</p>}
    <ul className="wa-order-list">{data.messages.filter(m => m.kind === 'event' || m.action).map(m => <li key={m.id}>
      <div><b>{m.direction === 'in' ? (m.action === 'confirm' ? (ar ? 'الزبون أكد الطلب' : 'Customer confirmed') : m.action === 'change' ? (ar ? 'الزبون يريد تعديل' : 'Customer wants a change') : (ar ? 'رد الزبون' : 'Reply')) : eventName(m.event, ar)}</b><small>{m.status === 'queued' ? (ar ? `تنرسل ${dayTime(m.sendAfter, ar)}` : `Goes out ${dayTime(m.sendAfter, ar)}`) : dayTime(m.at, ar)}</small></div>
      {m.direction === 'out' && <MessageState status={m.status} ar={ar} label title={m.error ?? undefined} />}
      {m.error && ['failed', 'skipped'].includes(m.status) && <p>{m.error}</p>}
      {m.status === 'queued' && <button type="button" className="admin-link" disabled={busy} onClick={() => void act(() => api(`/api/admin/whatsapp/messages/${m.id}`, { method: 'DELETE' }))}><X size={12} /> {ar ? 'لا ترسلها' : 'Don’t send'}</button>}
      {m.status === 'failed' && <button type="button" className="admin-link" disabled={busy} onClick={() => void act(() => api(`/api/admin/whatsapp/messages/${m.id}`, { method: 'POST' }))}><RotateCcw size={12} /> {ar ? 'أعد الإرسال' : 'Try again'}</button>}
    </li>)}</ul>
    {events.filter(e => !data.messages.some(m => m.event === e && m.status === 'queued')).map(e => <button key={e} type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy} onClick={() => { if (sentAlready(e) && !window.confirm(ar ? 'هذه الرسالة انرسلت قبل. تبعثها مرة ثانية؟' : 'Already sent. Send it again?')) return; void act(() => api(`/api/admin/whatsapp/orders/${orderId}`, { method: 'POST', json: { event: e } })); }}>{busy ? <LoaderCircle size={13} className="spin" /> : <Send size={13} />} {ar ? `ابعث: ${eventName(e, ar)}` : `Send: ${eventName(e, ar)}`}</button>)}
  </section>;
}
