'use client';
import Link from '@/components/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, LoaderCircle, RefreshCw, Search, Undo2, X } from 'lucide-react';
import { api, Modal, useFlash } from './ui';
import { KindPill, StatementLines } from './courier-statement';
import { iraqGovernorates } from '@/lib/iraq';
import { groupInt } from '@/lib/number-format';
import { paymentMethodNames } from '@/lib/accounts-rules';
import type { LineDetail, StatementSearchResult } from '@/lib/courier-statements';

const n = (v: number) => groupInt(v);
const day = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const baghdad = (iso: string) => day(new Date(Date.parse(iso) + 3 * 3600_000).toISOString());
const govName = (code: string) => iraqGovernorates.find(g => g.code === code)?.nameAr ?? code;
const statusNames: Record<string, string> = { pending: 'بانتظار التأكيد', confirmed: 'مؤكد', processing: 'قيد التجهيز', shipped: 'بالتوصيل', delivered: 'مسلّم', returned: 'راجع', cancelled: 'ملغي' };
const fieldNames: Record<string, string> = { amount: 'المبلغ', fee: 'الأجور', waybill: 'رقم الوصل', phone: 'الهاتف', governorate: 'المحافظة', note: 'الملاحظة' };

/** One search over every statement: waybill, phone, order number, customer or amount. */
export function StatementSearch({ version, initial, onOpen }: { version: number; initial: string; onOpen: (id: number) => void }) {
  const [q, setQ] = useState(initial), [state, setState] = useState<{ q: string; data?: StatementSearchResult; error?: string } | null>(null);
  const query = q.trim();
  useEffect(() => {
    // The search stays in the address, so coming back from an order shows the same results.
    const url = new URL(window.location.href);
    if (query) url.searchParams.set('q', query); else url.searchParams.delete('q');
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
    if (!query) return;
    let live = true;
    const timer = setTimeout(async () => {
      try { const data = await api<StatementSearchResult>(`/api/admin/accounts/statements?q=${encodeURIComponent(query)}`); if (live) setState({ q: query, data }); }
      catch (e) { if (live) setState({ q: query, error: e instanceof Error ? e.message : 'ما اشتغل البحث.' }); }
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [query, version]);
  const shown = query ? state : null, data = shown?.data, loading = !!query && state?.q !== query;
  return <section className="acc-card">
    <h2><Search size={17} /> البحث بالكشوفات</h2>
    <label className="admin-search stm-search"><Search size={16} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="رقم الوصل، الهاتف، رقم الطلب، الزبون أو المبلغ" aria-label="البحث بكل الكشوفات" />{loading && <LoaderCircle size={16} className="spin" />}</label>
    <div aria-live="polite">
      {shown?.error && <p className="acc-out">{shown.error}</p>}
      {data && !data.rows.length && !data.orders.length && <p className="acc-muted stm-none">ما لكينا «{shown.q}» بأي كشف ولا بطلبات التوصيل. جرّب آخر 4 أرقام من الهاتف أو الوصل.</p>}
      {data && data.rows.length > 0 && <div className="stm-found">
        {data.total > data.rows.length && <p className="acc-muted">لكينا {data.total} وصل، وهاي أول {data.rows.length}. زيد كلمة حتى تضيق النتائج.</p>}
        <StatementLines key={shown.q} first="all" onOpen={onOpen} rows={data.rows.map(r => ({ ...r, order: r.orderId ? { id: r.orderId, reference: r.reference ?? '', name: r.orderName ?? '' } : null }))} />
      </div>}
      {data && data.orders.length > 0 && <div className="stm-found"><h3>طلبات ما نازلة بأي كشف <small>{data.orders.length}</small></h3>
        <div className="acc-wrap"><table className="acc-table"><thead><tr><th>الطلب</th><th>الزبون</th><th>الحالة</th><th className="num">المبلغ</th></tr></thead><tbody>
          {data.orders.map(o => <tr key={o.id}><td><Link className="admin-strong-link" href={`/admin/orders/${o.id}`}>{o.reference}</Link><br /><small className="acc-muted">{day(o.day)}</small></td><td>{o.name}<br /><small className="acc-muted"><bdi dir="ltr">{o.phone}</bdi></small></td><td>{statusNames[o.status] ?? o.status}{o.settlementId && <><br /><small className="acc-muted">متسوي يدوي، كشف {o.settlementId}</small></>}</td><td className="num">{n(o.total)}</td></tr>)}
        </tbody></table></div></div>}
    </div>
  </section>;
}

/** What happened on this line, in one or two sentences. */
function explain(d: LineDetail) {
  const o = d.order;
  if (d.kind === 'old') return 'من طلبات السستم القديم، وصافيه محسوب ضمن حصة السستم القديم.';
  if (d.resolution === 'ignore') return 'ملغي من المراجعة. ما يأثر على أي طلب ولا حساب.';
  const adjustment = d.movement ? ` ${n(d.movement.amount)} ${d.movement.relief ? 'انشالت من' : 'انضافت على'} حساب الشركة كتسوية فرق.` : '';
  if (!o) return `${d.kind === 'dup' ? 'رقم الوصل موجود بكشف سابق.' : 'هذا الوصل ما إله طلب بالنظام.'}${adjustment}`;
  const gap = d.amount - o.expected;
  const compare = gap ? `الشركة حاسبته ${n(d.amount)} والمفروض ${n(o.expected)}، يعني ${gap < 0 ? 'ناقص' : 'زايد'} ${n(Math.abs(gap))}.` : `المبلغ مطابق ويه الطلب: ${n(d.amount)}.`;
  if (d.resolution === 'accept') return `${compare} اعتمدت مبلغ الكشف.${adjustment}`;
  if (d.resolution === 'system') return `${compare} اعتمدت مبلغ النظام، والفرق بقى بحساب الشركة.`;
  if (d.resolved) return compare;
  return `${compare}${o.status === 'returned' || o.status === 'cancelled' ? ` الطلب ${statusNames[o.status]} بالنظام.` : ''} بعده ينتظر قرارك.`;
}

type Decision = 'recheck' | 'accept' | 'system' | 'ignore' | 'reopen';

/** Details of one waybill: company's figures beside the store's, the decision, and a form to correct it. */
export function LineDialog({ id, canManage, onClose, onChanged }: { id: number; canManage: boolean; onClose: () => void; onChanged: () => void }) {
  const { flash, success, fail } = useFlash();
  const top = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<LineDetail | null>(null), [error, setError] = useState(''), [version, setVersion] = useState(0), [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    api<LineDetail>(`/api/admin/accounts/statements/rows/${id}`).then(d => { if (live) setData(d); }, e => { if (live) setError(e instanceof Error ? e.message : 'ما انفتحت التفاصيل.'); });
    return () => { live = false; };
  }, [id, version]);
  async function send(json: Record<string, unknown>) {
    setBusy(true);
    try { const r = await api<{ resolved: boolean; message: string }>(`/api/admin/accounts/statements/rows/${id}`, { method: 'PATCH', json }); if (r.resolved || json.action === 'edit') success(r.message); else fail(new Error(r.message)); setVersion(v => v + 1); onChanged(); }
    catch (e) { fail(e); } finally { setBusy(false); requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'nearest' })); }
  }
  const d = data, o = d?.order;
  const ask: Record<Decision, string> = {
    recheck: '',
    accept: 'اعتماد مبلغ الكشف؟ الفرق ينشال من حساب الشركة، وما تطالبها بيه بعد.',
    system: 'اعتماد مبلغ النظام؟ الطلب يصير مستلم بسعره بالنظام، والفرق يبقى بحساب الشركة.',
    ignore: 'إلغاء الوصل من المراجعة؟ استخدمه إذا مبلغه محسوب من قبل. ما يتغير أي طلب ولا حساب.',
    reopen: `ترجيع الوصل للمراجعة؟${o ? ` الطلب ${o.reference} يرجع مثل ما جان قبل الكشف لحد ما تقرر، فمبيعاتك ممكن تنقص مؤقتاً.` : ''}`,
  };
  const decide = (action: Decision) => { if (!ask[action] || window.confirm(ask[action])) void send({ action }); };
  return <Modal title="تفاصيل الوصل" onClose={onClose} wide>
    <div ref={top}>{flash}</div>
    {error && <p className="acc-out">{error}</p>}
    {!d ? !error && <p className="acc-muted"><LoaderCircle size={15} className="spin" /> جاري الفتح</p> : <div className="stm-detail">
      <header><KindPill kind={d.kind} resolved={d.resolved} resolution={d.resolution} /><strong><bdi dir="ltr">{d.waybill}</bdi></strong><Link className="admin-link" href={`/admin/accounts/couriers/${d.settlementId}`}>كشف رقم {d.settlementId}</Link></header>
      <p>{explain(d)}</p>
      <table className="acc-table"><thead><tr><th /><th>بكشف الشركة</th><th>بالنظام</th></tr></thead><tbody>
        <tr className={o && d.amount !== o.expected ? 'is-diff' : ''}><th scope="row">المبلغ</th><td><strong>{n(d.amount)}</strong>{d.oldAmount != null && <> <small className="acc-muted">(جان {n(d.oldAmount)})</small></>}</td><td>{o ? <><strong>{n(o.expected)}</strong>{o.expected !== o.total && <><br /><small className="acc-muted">سعر الطلب {n(o.total)}، مدفوع مسبقاً</small></>}</> : '—'}</td></tr>
        <tr><th scope="row">أجور التوصيل</th><td>{n(d.fee)}</td><td>{o ? o.fee == null ? 'بعدها ما محددة' : n(o.fee) : '—'}</td></tr>
        <tr><th scope="row">الهاتف</th><td><bdi dir="ltr">{d.phone}</bdi></td><td>{o ? <bdi dir="ltr">{o.phone}</bdi> : '—'}</td></tr>
        <tr><th scope="row">المحافظة</th><td>{d.governorate || '—'}</td><td>{o ? govName(o.governorate) : '—'}</td></tr>
        <tr><th scope="row">التاريخ</th><td>{day(d.date)}</td><td>{o ? day(o.day) : '—'}</td></tr>
        <tr><th scope="row">الطلب</th><td>{d.note || '—'}</td><td>{o ? <><Link className="admin-strong-link" href={`/admin/orders/${o.id}`}>{o.reference}</Link><br />{o.name}<br /><small className="acc-muted">{statusNames[o.status] ?? o.status} · {paymentMethodNames[o.paymentMethod] ?? o.paymentMethod} · {o.paymentStatus === 'paid' ? 'مستلم' : 'غير مستلم'}</small></> : 'ماكو طلب مربوط'}</td></tr>
      </tbody></table>
      <p className="acc-muted">{d.courierName} · كشفها <bdi dir="ltr">{d.statementNo}</bdi> بتاريخ {baghdad(d.statementAt)}{d.resolvedAt ? ` · انحسم ${baghdad(d.resolvedAt)}` : ''}</p>
      {d.editedAt && <p className="acc-muted">آخر تعديل {baghdad(d.editedAt)}.{d.original && ` المطبوع بكشف الشركة: ${Object.entries(d.original).map(([k, v]) => `${fieldNames[k] ?? k} ${typeof v === 'number' ? n(v) : v || 'فارغ'}`).join('، ')}.`}</p>}
      {canManage && d.kind !== 'old' && <div className="acc-actions">{d.resolved
        ? <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy} onClick={() => decide('reopen')}><Undo2 size={13} /> رجّعه للمراجعة</button>
        : <>
          {o && <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy} onClick={() => decide('recheck')}><RefreshCw size={13} /> إعادة فحص</button>}
          <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy} onClick={() => decide('accept')}><Check size={13} /> اعتماد مبلغ الكشف</button>
          {o && d.amount > 0 && <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy} onClick={() => decide('system')}><Check size={13} /> اعتماد مبلغ النظام</button>}
          {!o && <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy} onClick={() => decide('ignore')}><X size={13} /> إلغاء</button>}
        </>}</div>}
      {canManage && <EditForm key={version + (d.editedAt ?? '') + (d.resolvedAt ?? '')} d={d} busy={busy} onSave={json => void send({ action: 'edit', ...json })} />}
    </div>}
  </Modal>;
}

type Then = 'review' | 'accept' | 'system' | 'ignore';
function EditForm({ d, busy, onSave }: { d: LineDetail; busy: boolean; onSave: (json: Record<string, unknown>) => void }) {
  const start = { amount: String(d.amount), fee: String(d.fee), waybill: d.waybill, phone: d.phone, governorate: d.governorate, note: d.note, reference: d.order?.reference ?? '' };
  const [f, setF] = useState(start), [then, setThen] = useState<Then>(d.resolution === 'accept' || d.resolution === 'system' || d.resolution === 'ignore' ? d.resolution : 'review');
  const set = (key: keyof typeof start) => (e: { target: { value: string } }) => setF(v => ({ ...v, [key]: e.target.value }));
  const old = d.kind === 'old', reference = f.reference.trim().toUpperCase();
  const amount = Number(f.amount), fee = Number(f.fee), delta = amount - fee - (d.amount - d.fee);
  const moves = amount !== d.amount || fee !== d.fee || reference !== start.reference.toUpperCase();
  const target = reference && [d.order, ...d.near].find(x => x?.reference.toUpperCase() === reference);
  const differs = moves && !(target && target.expected === amount && !['returned', 'cancelled', 'pending'].includes(target.status));
  const options: [Then, string][] = [['review', 'خليه بقائمة المراجعة'], ['accept', 'اعتمد مبلغ الكشف، والفرق ينشال من حساب الشركة'], ...(reference ? [['system', 'اعتمد مبلغ النظام، والفرق يبقى بحساب الشركة'] as [Then, string]] : [['ignore', 'ألغي الوصل، محسوب من قبل'] as [Then, string]])];
  const choice = options.some(([key]) => key === then) ? then : 'review';
  const dirty = (Object.keys(start) as (keyof typeof start)[]).some(k => f[k].trim() !== start[k]);
  function submit(e: FormEvent) { e.preventDefault(); onSave({ ...f, then: differs ? choice : 'review' }); }
  return <form className="stm-edit" onSubmit={submit}>
    <h3>تعديل التفاصيل</h3>
    {old && <p className="acc-muted">وصل من السستم القديم: المبلغ والأجور متسجلة بحصة السستم القديم وما تتغير من هنا.</p>}
    <div className="admin-form-grid">
      <label className="admin-field"><span>المبلغ بالكشف (د.ع)</span><input type="number" min="0" inputMode="numeric" required disabled={old} value={f.amount} onChange={set('amount')} /></label>
      <label className="admin-field"><span>أجور التوصيل (د.ع)</span><input type="number" min="0" inputMode="numeric" required disabled={old} value={f.fee} onChange={set('fee')} /></label>
      <label className="admin-field"><span>رقم الوصل</span><input dir="ltr" inputMode="numeric" required value={f.waybill} onChange={set('waybill')} /></label>
      <label className="admin-field"><span>الهاتف</span><input dir="ltr" inputMode="tel" required value={f.phone} onChange={set('phone')} /></label>
      <label className="admin-field"><span>المحافظة</span><input value={f.governorate} onChange={set('governorate')} /></label>
      <label className="admin-field"><span>الملاحظة</span><input value={f.note} onChange={set('note')} /></label>
      {!old && <div className="admin-field admin-field-full"><label className="admin-field"><span>رقم الطلب المربوط</span><input dir="ltr" value={f.reference} placeholder="UR-" onChange={set('reference')} /></label>
        {d.near.length > 0 && <div className="acc-chips stm-near"><small className="acc-muted">طلبات ثانية لنفس الهاتف:</small>{d.near.map(x => <button key={x.id} type="button" disabled={!!x.linked} onClick={() => setF(v => ({ ...v, reference: x.reference }))}>{x.reference} · {n(x.expected)} · {day(x.day)}{x.linked ? ' · مربوط' : ''}</button>)}</div>}</div>}
      {differs && <label className="admin-field admin-field-full"><span>{reference ? 'إذا بقى المبلغ مختلف عن الطلب' : 'الوصل ما إله طلب، شنو نسوي بيه'}</span><select value={choice} onChange={e => setThen(e.target.value as Then)}>{options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
    </div>
    {moves && <p className="acc-muted">{delta ? `المتوقع من كشف ${d.settlementId} ${delta > 0 ? 'يزيد' : 'ينقص'} ${n(Math.abs(delta))}. ` : ''}الفلوس اللي استلمتها ما تتغير، وحساب الشركة ينحسب من جديد.</p>}
    <div className="acc-actions"><button className="admin-btn admin-btn-primary" disabled={busy || !dirty}>{busy ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} حفظ التعديل</button></div>
  </form>;
}
