'use client';

/**
 * Wholesale debts (الديون): who owes what across all their credit invoices, a running account
 * statement per trader, and one "received" action that pays their oldest invoices first.
 */
import { useEffect, useState } from 'react';
import { HandCoins, LoaderCircle, Phone, Plus, Printer, ReceiptText, Search, Wallet } from 'lucide-react';
import type { Debtor, WholesaleInvoice } from '@/lib/wholesale-data';
import { accountNames } from '@/lib/accounts-rules';
import { api, Modal } from './ui';

const number = (v: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(v));
const iqd = (v: number) => `${number(v)} د.ع`;
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Baghdad' });
const ageDays = (iso: string | null) => iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)) : 0;
const isVoid = (r: WholesaleInvoice) => r.status === 'cancelled' || r.status === 'returned';

export type DebtTrader = Pick<Debtor, 'phone' | 'name' | 'shop' | 'city'>;

export function DebtsPanel({ debtors, canManage, onOpen, onNewInvoice }: { debtors: Debtor[]; canManage: boolean; onOpen: (d: Debtor) => void; onNewInvoice: (d: Debtor) => void }) {
  const [q, setQ] = useState('');
  const term = q.trim().toLowerCase();
  const list = debtors.filter(d => !term || `${d.name} ${d.phone} ${d.shop} ${d.city}`.toLowerCase().includes(term));
  const total = debtors.reduce((t, d) => t + d.owed, 0);
  const old = debtors.filter(d => ageDays(d.oldestOpen) > 30);
  return <div className="wsd">
    <div className="wsd-sum">
      <div className="wsd-sum-main"><span>مجموع الديون</span><b>{number(total)}<small>د.ع</small></b><p>{debtors.length} تاجر عليهم دين · {debtors.reduce((t, d) => t + d.openInvoices, 0)} فاتورة مفتوحة</p></div>
      <div><span>أكبر دين</span><b>{debtors[0] ? number(debtors[0].owed) : 0}<small>د.ع</small></b><p>{debtors[0]?.name ?? '—'}</p></div>
      <div className={old.length ? 'warn' : ''}><span>ديون أقدم من 30 يوم</span><b>{number(old.reduce((t, d) => t + d.owed, 0))}<small>د.ع</small></b><p>{old.length} تاجر</p></div>
    </div>
    <label className="wd-search wsd-search"><Search size={17} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="ابحث باسم التاجر أو الموبايل…" aria-label="البحث في الديون" /></label>
    {!debtors.length ? <p className="wd-all-clear">ماكو ديون. كل التجار مسددين.</p> : !list.length ? <p className="wd-empty">ماكو تاجر مطابق للبحث.</p> :
      <div className="wsd-list">{list.map(d => { const age = ageDays(d.oldestOpen); return <article key={d.phone} className="wsd-row">
        <button type="button" className="wsd-who" onClick={() => onOpen(d)}><span className="wd-avatar">{d.name.slice(0, 1)}</span><span><b>{d.name}</b><small><bdi dir="ltr">{d.phone}</bdi>{d.shop ? ` · ${d.shop}` : ''}</small></span></button>
        <div className="wsd-cell"><span>الفواتير</span><b>{d.invoices}</b><small>{d.openInvoices} مفتوحة</small></div>
        <div className="wsd-cell"><span>المشتريات</span><b>{number(d.total)}</b><small>مقبوض {number(d.paid)}</small></div>
        <div className={`wsd-cell wsd-age ${age > 30 ? 'late' : ''}`}><span>أقدم دين</span><b>{age} يوم</b><small>{d.lastPayment ? `آخر دفعة ${day(d.lastPayment)}` : 'ما دافع بعد'}</small></div>
        <div className="wsd-cell wsd-owed"><span>المطلوب</span><b>{number(d.owed)}</b><small>د.ع</small></div>
        <div className="wsd-actions">
          <button type="button" className="wd-btn" onClick={() => onOpen(d)}><ReceiptText size={14} />كشف الحساب</button>
          {canManage && <button type="button" className="wd-icon-btn" title="فاتورة جديدة لنفس التاجر" aria-label={`فاتورة جديدة لـ ${d.name}`} onClick={() => onNewInvoice(d)}><Plus size={15} /></button>}
        </div>
      </article>; })}</div>}
  </div>;
}

type Entry = { key: string; date: string; label: string; detail?: string; debit: number; credit: number; dead?: boolean; ref?: string };

function ledger(invoices: WholesaleInvoice[]) {
  const entries: Entry[] = [];
  for (const r of invoices) {
    const pcs = r.items.reduce((t, i) => t + i.quantity, 0);
    if (isVoid(r)) { entries.push({ key: `i${r.id}`, date: r.createdAt, label: `فاتورة ${r.reference}`, detail: `${pcs} قطعة · ملغاة / مرتجعة`, debit: 0, credit: 0, dead: true, ref: r.reference }); continue; }
    entries.push({ key: `i${r.id}`, date: r.createdAt, label: `فاتورة ${r.reference}`, detail: `${pcs} قطعة${r.payment === 'cash' ? ' · نقد' : ' · آجل'}`, debit: r.total, credit: 0, ref: r.reference });
    const upfront = Math.max(0, r.paid - r.payments.reduce((t, p) => t + p.amount, 0));
    if (upfront) entries.push({ key: `u${r.id}`, date: r.createdAt, label: 'مدفوع وقت البيع', detail: r.reference, debit: 0, credit: upfront });
    for (const p of r.payments) entries.push({ key: `p${p.id}`, date: p.createdAt, label: 'دفعة', detail: `${r.reference}${p.note ? ` · ${p.note}` : ''}`, debit: 0, credit: p.amount });
  }
  entries.sort((a, b) => a.date.localeCompare(b.date) || (a.debit ? -1 : 1));
  let balance = 0;
  return entries.map(e => { balance += e.debit - e.credit; return { ...e, balance }; });
}

export function StatementModal({ trader, canManage, onClose, onPaid }: { trader: DebtTrader; canManage: boolean; onClose: () => void; onPaid: () => void }) {
  const [invoices, setInvoices] = useState<WholesaleInvoice[] | null>(null);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(false);
  useEffect(() => {
    let live = true;
    api<{ invoices: WholesaleInvoice[] }>(`/api/admin/wholesale/statement?phone=${encodeURIComponent(trader.phone)}`)
      .then(r => { if (live) setInvoices(r.invoices); })
      .catch(e => { if (live) setError(e instanceof Error ? e.message : 'تعذر تحميل الكشف'); });
    return () => { live = false; };
  }, [trader.phone]);
  const rows = invoices ? ledger(invoices) : [];
  const live = (invoices ?? []).filter(r => !isVoid(r));
  const total = live.reduce((t, r) => t + r.total, 0), paid = live.reduce((t, r) => t + Math.min(r.paid, r.total), 0), owed = live.reduce((t, r) => t + r.remaining, 0);
  return <Modal title={`كشف حساب · ${trader.name}`} onClose={onClose} wide>
    <div className="wsd-statement">
      <div className="wsd-st-head"><div><h3>{trader.name}</h3><p><Phone size={13} /> <bdi dir="ltr">{trader.phone}</bdi>{trader.shop ? ` · ${trader.shop}` : ''}{trader.city ? ` · ${trader.city}` : ''}</p></div><small>كشف بتاريخ {day(new Date().toISOString())}</small></div>
      {error ? <p className="admin-error">{error}</p> : !invoices ? <p className="admin-hint"><LoaderCircle size={15} className="spin" /> جاري التحميل…</p> : <>
        <div className="wsd-st-sum"><div><span>مجموع المشتريات</span><b>{iqd(total)}</b></div><div><span>المدفوع</span><b>{iqd(paid)}</b></div><div className={owed ? 'owed' : 'clear'}><span>الدين الحالي</span><b>{iqd(owed)}</b></div></div>
        <div className="wd-table-scroll"><table className="wd-table wsd-ledger"><thead><tr><th>التاريخ</th><th>البيان</th><th>عليه</th><th>دفع</th><th>الرصيد</th></tr></thead>
          <tbody>{rows.map(e => <tr key={e.key} className={e.dead ? 'wd-void-row' : e.credit ? 'wsd-pay' : ''}><td>{day(e.date)}</td><td><b>{e.label}</b>{e.detail && <small>{e.detail}</small>}</td><td>{e.debit ? number(e.debit) : ''}</td><td>{e.credit ? number(e.credit) : ''}</td><td><b>{number(e.balance)}</b></td></tr>)}</tbody>
          <tfoot><tr><td colSpan={2}>المجموع</td><td>{number(total)}</td><td>{number(paid)}</td><td><b>{number(owed)}</b></td></tr></tfoot></table></div>
      </>}
    </div>
    {paying && invoices && <AccountPayment trader={trader} owed={owed} onCancel={() => setPaying(false)} onDone={() => { setPaying(false); onPaid(); }} />}
    {!paying && <div className="admin-modal-actions wsd-st-actions">
      <button type="button" className="wd-btn" onClick={() => window.print()} disabled={!invoices}><Printer size={15} />طباعة الكشف</button>
      {canManage && owed > 0 && <button type="button" className="wd-btn wd-primary" onClick={() => setPaying(true)}><HandCoins size={15} />استلام دفعة</button>}
    </div>}
  </Modal>;
}

function AccountPayment({ trader, owed, onCancel, onDone }: { trader: DebtTrader; owed: number; onCancel: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState(String(owed));
  const [account, setAccount] = useState<'cash' | 'master' | 'qaseh'>('cash');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const value = Math.round(Number(amount) || 0);
  const valid = value > 0 && value <= owed;
  async function submit() {
    setBusy(true); setError('');
    try { await api('/api/admin/wholesale/trader-payment', { method: 'POST', json: { phone: trader.phone, amount: value, account, note } }); onDone(); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر تسجيل الدفعة'); setBusy(false); }
  }
  return <div className="wsd-pay-box">
    <h4><Wallet size={16} /> استلام دفعة على الحساب</h4>
    <p className="admin-hint">المبلغ يتوزع على فواتيره المفتوحة من الأقدم للأحدث.</p>
    <label className="admin-field"><span>المبلغ بالدينار</span><input type="number" min={1} max={owed} value={amount} disabled={busy} onChange={e => setAmount(e.target.value)} />
      {value !== owed && <button type="button" className="wd-full-amount" onClick={() => setAmount(String(owed))}>كامل الدين ({iqd(owed)})</button>}
      {value > 0 && value < owed && <small>يبقى عليه {iqd(owed - value)}</small>}
      {value > owed && <small className="admin-error">أكثر من الدين ({iqd(owed)})</small>}</label>
    <div className="admin-field"><span>وين وصل المبلغ</span><div className="wd-account-pick">{(['cash', 'master', 'qaseh'] as const).map(k => <button key={k} type="button" className={account === k ? 'on' : ''} disabled={busy} onClick={() => setAccount(k)}>{accountNames[k]}</button>)}</div></div>
    <label className="admin-field"><span>ملاحظة</span><input value={note} maxLength={200} disabled={busy} onChange={e => setNote(e.target.value)} placeholder="اختياري" /></label>
    {error && <p className="admin-error" role="alert">{error}</p>}
    <div className="admin-modal-actions"><button type="button" className="wd-btn" onClick={onCancel} disabled={busy}>رجوع</button><button type="button" className="wd-btn wd-primary" disabled={busy || !valid} onClick={() => void submit()}>{busy ? <LoaderCircle size={15} className="spin" /> : <HandCoins size={15} />}{value === owed ? 'تسديد كامل الدين' : 'تسجيل الدفعة'}</button></div>
  </div>;
}
