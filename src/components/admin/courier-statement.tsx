'use client';
import Link from '@/components/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { AlertTriangle, Check, FileUp, History, Link2, LoaderCircle, Pencil, RefreshCw, Search, X } from 'lucide-react';
import { api } from './ui';
import { groupInt } from '@/lib/number-format';
import { accountNames, paymentMethodNames } from '@/lib/accounts-rules';
import { lineSearch, type SearchableLine } from '@/lib/statement-search';
import type { RowKind } from '@/lib/courier-statement';
import type { StatementLine, StatementPreview } from '@/lib/courier-statements';

const n = (v: number) => groupInt(v);
const signed = (v: number) => v < 0 ? `−${n(-v)}` : n(v);
const day = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const statementDay = (iso: string) => new Date(Date.parse(iso) + 3 * 3600_000).toISOString().slice(0, 10);

type Line = SearchableLine & { serial: number; waybill: string; phone: string; governorate: string; date: string; amount: number; oldAmount: number | null; fee: number; note: string; kind: string; reason: string; order: { id: number; reference: string; name: string; paymentMethod?: string; status?: string } | null; id?: number; resolved?: boolean; resolution?: string | null };

export function KindPill({ kind, resolved, resolution }: { kind: string; resolved?: boolean; resolution?: string | null }) {
  if (kind === 'match') return <span className="acc-pill ok"><Check size={13} /> مطابق</span>;
  if (kind === 'old') return <span className="acc-pill muted"><History size={13} /> سستم قديم</span>;
  if (resolution === 'ignore') return <span className="acc-pill muted"><X size={13} /> ملغي</span>;
  if (resolution === 'system') return <span className="acc-pill ok"><Check size={13} /> مبلغ النظام</span>;
  if (resolution === 'accept') return <span className="acc-pill ok"><Check size={13} /> مبلغ الكشف</span>;
  if (resolved) return <span className="acc-pill ok"><Check size={13} /> انحل</span>;
  if (kind === 'diff') return <span className="acc-pill warn"><AlertTriangle size={13} /> مختلف</span>;
  return <span className="acc-pill danger"><X size={13} /> {kind === 'dup' ? 'مكرر' : 'ما إله طلب'}</span>;
}

/** Statement lines with their tick, shared by the review before saving and the saved statement page. */
export function StatementLines({ rows: all, onOpen, first, filter = false }: { rows: Line[]; onOpen?: (id: number) => void; first?: string; filter?: boolean }) {
  const [q, setQ] = useState('');
  const rows = q.trim() ? all.filter(lineSearch(q)) : all;
  const review = (r: Line) => !r.resolved && r.kind !== 'match' && r.kind !== 'old';
  const groups: { key: string; label: string; test: (r: Line) => boolean }[] = [
    { key: 'review', label: 'تحتاج مراجعة', test: review },
    { key: 'match', label: 'مطابق', test: r => r.kind === 'match' },
    { key: 'done', label: 'انحلت', test: r => !!r.resolved && r.kind !== 'match' && r.kind !== 'old' },
    { key: 'edited', label: 'معدّلة', test: r => !!r.original },
    { key: 'old', label: 'سستم قديم', test: r => r.kind === 'old' },
    { key: 'all', label: 'الكل', test: () => true },
  ];
  const shown = groups.map(g => ({ ...g, rows: rows.filter(g.test) })).filter(g => g.rows.length);
  const [tab, setTab] = useState(first ?? shown[0]?.key ?? 'all');
  const active = shown.find(g => g.key === tab) ?? shown[0];
  const box = filter && <label className="admin-search stm-search"><Search size={16} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="ابحث بهذا الكشف" aria-label="ابحث بهذا الكشف" /></label>;
  if (!active) return filter ? <>{box}<p className="acc-muted stm-none">ما لكينا «{q.trim()}» بهذا الكشف.</p></> : null;
  return <>
    {box}
    <div className="acc-seg stm-seg" role="tablist">{shown.map(g => <button key={g.key} type="button" role="tab" aria-selected={g.key === active.key} className={g.key === active.key ? 'is-on' : ''} onClick={() => setTab(g.key)}>{g.label} ({g.rows.length})</button>)}</div>
    <div className="acc-wrap stm-scroll"><table className="acc-table"><thead><tr><th>ت</th><th>النتيجة</th><th>الوصل</th><th>الطلب</th><th className="num">المبلغ</th><th className="num">الأجور</th><th className="num">الصافي</th></tr></thead><tbody>
      {active.rows.map(r => <tr key={r.id ?? r.serial}>
        <td>{r.serial}</td>
        <td><KindPill kind={r.kind} resolved={r.resolved} resolution={r.resolution} />{r.reason && <><br /><small className="acc-muted">{r.reason}</small></>}{r.original && <><br /><small className="acc-muted">معدّل</small></>}</td>
        <td>{onOpen && r.id ? <button type="button" className="stm-open" aria-label={`تفاصيل الوصل ${r.waybill}`} onClick={() => onOpen(r.id!)}><bdi dir="ltr">{r.waybill}</bdi><Pencil size={13} /></button> : <bdi dir="ltr">{r.waybill}</bdi>}<br /><small className="acc-muted">{first && r.settlementId ? `كشف ${r.settlementId} · ` : ''}<bdi dir="ltr">{r.phone}</bdi> · {day(r.date)}{r.governorate ? ` · ${r.governorate}` : ''}</small></td>
        <td>{r.order ? <><Link className="admin-strong-link" href={`/admin/orders/${r.order.id}`} target="_blank">{r.order.reference}</Link><br /><small className="acc-muted">{r.order.name}{r.order.paymentMethod && r.order.paymentMethod !== 'cod' ? ` · ${paymentMethodNames[r.order.paymentMethod] ?? r.order.paymentMethod}` : ''}</small></> : '—'}{r.note && <><br /><small className="acc-muted">{r.note}</small></>}</td>
        <td className="num">{n(r.amount)}{r.oldAmount != null && <><br /><small className="acc-muted"><s>{n(r.oldAmount)}</s></small></>}</td>
        <td className="num">−{n(r.fee)}</td>
        <td className="num"><strong>{signed(r.amount - r.fee)}</strong></td>
      </tr>)}
    </tbody></table></div>
  </>;
}

/** Upload the company's PDF → review what matched → confirm the money was received. */
export function StatementUpload({ courier, today, onDone, onError }: { courier: { id: number; name: string }; today: string; onDone: (text: string) => void; onError: (error: unknown) => void }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null), [data, setData] = useState<StatementPreview | null>(null), [busy, setBusy] = useState<'read' | 'save' | null>(null);
  const [received, setReceived] = useState(''), [account, setAccount] = useState<'cash' | 'master'>('cash'), [date, setDate] = useState(today), [note, setNote] = useState(''), [invoice, setInvoice] = useState('');
  const form = (f: File) => { const body = new FormData(); body.append('file', f); body.append('courierId', String(courier.id)); return body; };
  const clear = () => { setFile(null); setData(null); setReceived(''); setNote(''); if (input.current) input.current.value = ''; };

  async function read(f: File | undefined) {
    if (!f) return;
    setBusy('read'); setData(null);
    try {
      const result = await api<StatementPreview>('/api/admin/accounts/statements/preview', { method: 'POST', body: form(f) });
      setFile(f); setData(result); setDate(statementDay(result.statementAt)); setReceived('');
      setInvoice('');
    } catch (e) { clear(); onError(e); } finally { setBusy(null); if (input.current) input.current.value = ''; }
  }
  const count = (kinds: RowKind[]) => data?.rows.filter(r => kinds.includes(r.kind)).length ?? 0;
  const matched = count(['match']), old = count(['old']), review = count(['diff', 'none', 'dup']);
  const got = data ? (received === '' ? data.net : Number(received)) : 0, diff = data ? got - data.net : 0;
  const needsInvoice = !!data && data.oldNet > 0 && !invoice;

  async function save() {
    if (!data || !file) return;
    if (!window.confirm(`تأكيد استلام ${n(got)} د.ع من ${courier.name}؟\n${matched} طلب يتأشر مستلم${review ? `، و${review} تبقى بالمراجعة` : ''}.`)) return;
    setBusy('save');
    const body = form(file);
    for (const [key, value] of Object.entries({ digest: data.digest, receivedIqd: String(got), account, settledAt: date, note, oldInvoiceId: invoice === 'opening' ? '' : invoice })) body.append(key, value);
    try { const r = await api<{ settlementId: number; matched: number; review: number }>('/api/admin/accounts/statements', { method: 'POST', body }); clear(); onDone(`انحفظ كشف رقم ${r.settlementId}: ${r.matched} طلب مستلم${r.review ? `، و${r.review} بالمراجعة` : ''}.`); router.refresh(); }
    catch (e) { onError(e); } finally { setBusy(null); }
  }

  return <section className="acc-card">
    <h2><FileUp size={17} /> رفع كشف PDF</h2>
    <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={e => void read(e.target.files?.[0])} />
    {!data ? <>
      <p className="acc-muted">ارفع الكشف مثل ما وصلك من {courier.name}. ينقرا ويتطابق ويه الطلبات، وما ينحفظ شي إلا بعد ما تأكد.</p>
      <button type="button" className="admin-btn admin-btn-primary" disabled={busy !== null} onClick={() => input.current?.click()}>{busy === 'read' ? <><LoaderCircle size={15} className="spin" /> جاري قراءة الكشف</> : <><FileUp size={15} /> اختيار ملف الكشف</>}</button>
    </> : <>
      <p className="acc-muted">كشف <bdi dir="ltr">{data.statementNo}</bdi> بتاريخ {day(statementDay(data.statementAt))}. المجموع مطابق للمكتوب بالكشف. <strong>بعده ما محفوظ.</strong></p>
      <div className="acc-sum"><div><span>مبالغ {data.rows.length} وصل</span><strong>{n(data.gross)}</strong></div><div><span>أجور التوصيل</span><strong>−{n(data.fees)}</strong></div><div><span>الصافي</span><strong>{signed(data.net)}</strong></div><div><span>منها للسستم القديم</span><strong>{signed(data.oldNet)}</strong></div></div>
      <div className="stm-counts"><span className="acc-pill ok"><Check size={13} /> {matched} مطابق</span>{review > 0 && <span className="acc-pill warn"><AlertTriangle size={13} /> {review} تحتاج مراجعة</span>}{old > 0 && <span className="acc-pill muted"><History size={13} /> {old} سستم قديم</span>}</div>
      <StatementLines rows={data.rows} />
      {data.missing.length > 0 && <details className="stm-more"><summary>{data.missing.length} طلب مسلّم بالنظام وما موجود بهذا الكشف ({n(data.missing.reduce((s, o) => s + o.total, 0))})</summary><p className="acc-muted">ممكن تنزل بالكشف الجاي. إذا طوّلت اسأل الشركة عنها.</p><div className="acc-wrap"><table className="acc-table"><tbody>{data.missing.map(o => <tr key={o.id}><td><Link className="admin-strong-link" href={`/admin/orders/${o.id}`} target="_blank">{o.reference}</Link></td><td>{o.name}</td><td><bdi dir="ltr">{o.phone}</bdi></td><td>{day(o.day)}</td><td className="num">{n(o.total)}</td></tr>)}</tbody></table></div></details>}
      <div className="admin-form-grid stm-form">
        <label className="admin-field"><span>المبلغ اللي استلمته (د.ع)</span><input type="number" min="0" step="250" inputMode="numeric" placeholder={String(data.net)} value={received} onChange={e => setReceived(e.target.value)} /></label>
        <label className="admin-field"><span>وين دخلت الفلوس</span><select value={account} onChange={e => setAccount(e.target.value as 'cash' | 'master')}><option value="cash">{accountNames.cash}</option><option value="master">{accountNames.master}</option></select></label>
        <label className="admin-field"><span>تاريخ الاستلام</span><input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <label className="admin-field"><span>ملاحظة</span><input value={note} onChange={e => setNote(e.target.value)} /></label>
        {data.oldNet > 0 && <label className="admin-field admin-field-full"><span>وين تتسجل حصة السستم القديم ({n(data.oldNet)})</span><select value={invoice} onChange={e => setInvoice(e.target.value)}><option value="">اختر</option>{data.invoices.map(i => <option key={i.id} value={i.id} disabled={i.remaining < data.oldNet}>دفعة على {i.reference} · {i.name} (متبقي {n(i.remaining)})</option>)}<option value="opening">رصيد افتتاحي بدون فاتورة</option></select></label>}
      </div>
      {diff !== 0 && <div className="acc-diff warn">{diff < 0 ? `ناقص ${n(-diff)} د.ع عن الكشف. الفرق يبقى بذمة الشركة.` : `زايد ${n(diff)} د.ع عن الكشف. راجع المبلغ.`}</div>}
      {data.toDeliver > 0 && <p className="acc-muted">{data.toDeliver} طلب بعده ما مسجل مسلّم، يتحول إلى «تم التسليم» بتاريخ الكشف.</p>}
      <div className="acc-actions"><button type="button" className="admin-btn admin-btn-primary" disabled={busy !== null || needsInvoice || !(got >= 0)} onClick={() => void save()}>{busy === 'save' ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} تأكيد الاستلام</button><button type="button" className="admin-btn admin-btn-ghost" disabled={busy !== null} onClick={clear}>إلغاء</button></div>
      {needsInvoice && <p className="acc-muted">اختر وين تتسجل حصة السستم القديم حتى تكدر تأكد.</p>}
    </>}
  </section>;
}

/** Waybills from saved statements that still differ from the store. */
export function StatementReview({ rows, canManage, onOpen, onDone, onError }: { onOpen: (id: number) => void; rows: StatementLine[]; canManage: boolean; onDone: (text: string) => void; onError: (error: unknown) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<number | null>(null);
  if (!rows.length) return null;
  async function act(row: StatementLine, body: { action: 'recheck' | 'accept' | 'system' | 'ignore' } | { action: 'link'; reference: string }) {
    setBusy(row.id);
    try { const r = await api<{ resolved: boolean; message: string }>(`/api/admin/accounts/statements/rows/${row.id}`, { method: 'PATCH', json: body }); if (r.resolved) onDone(r.message); else onError(new Error(r.message)); router.refresh(); }
    catch (e) { onError(e); } finally { setBusy(null); }
  }
  const link = (row: StatementLine) => { const reference = window.prompt(`رقم الطلب للوصل ${row.waybill}`, 'UR-'); if (reference?.trim()) void act(row, { action: 'link', reference }); };
  const accept = (row: StatementLine) => { if (window.confirm(`اعتماد مبلغ الكشف ${n(row.amount)} للوصل ${row.waybill}؟\nالفرق ينشال من حساب الشركة، وما تطالبها بيه بعد.`)) void act(row, { action: 'accept' }); };
  const system = (row: StatementLine) => { if (window.confirm(`اعتماد مبلغ النظام للطلب ${row.reference}؟\nالطلب يصير مستلم بسعره بالنظام، والفرق عن الكشف (${n(row.amount)}) يبقى بحساب الشركة.`)) void act(row, { action: 'system' }); };
  const ignore = (row: StatementLine) => { if (window.confirm(`إلغاء الوصل ${row.waybill} من المراجعة؟\nاستخدمه إذا مبلغه محسوب من قبل بالنظام. ما يتغير أي طلب ولا حساب.`)) void act(row, { action: 'ignore' }); };
  return <section className="acc-card">
    <h2><AlertTriangle size={17} /> وصولات تحتاج مراجعة <small>{rows.length}</small></h2>
    <p className="acc-muted">إذا غيّرت سعر الطلب اضغط «إعادة فحص». إذا الوصل محسوب من قبل بالنظام اضغط «إلغاء». «اعتماد مبلغ الكشف» يشيل الفرق من حساب الشركة، و«اعتماد مبلغ النظام» يخليه بحسابها.</p>
    <div className="stm-review">{rows.map(r => <article key={r.id}>
      <header><KindPill kind={r.kind} /><strong><bdi dir="ltr">{r.waybill}</bdi></strong><Link className="admin-link" href={`/admin/accounts/couriers/${r.settlementId}`}>كشف {r.settlementId}</Link></header>
      <p>{r.orderId ? <><Link className="admin-strong-link" href={`/admin/orders/${r.orderId}`}>{r.reference}</Link> · {r.orderName} · </> : null}<bdi dir="ltr">{r.phone}</bdi> · {day(r.date)}{r.note ? ` · ${r.note}` : ''}</p>
      <p>بالكشف <b>{n(r.amount)}</b>{r.oldAmount != null ? ` (جان ${n(r.oldAmount)})` : ''}{r.reason ? ` · ${r.reason}` : ''}</p>
      <div className="acc-actions"><button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={() => onOpen(r.id)}><Pencil size={13} /> تفاصيل وتعديل</button>{canManage && <>
        {r.orderId ? <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy !== null} onClick={() => void act(r, { action: 'recheck' })}>{busy === r.id ? <LoaderCircle size={13} className="spin" /> : <RefreshCw size={13} />} إعادة فحص</button>
          : r.kind !== 'dup' && <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy !== null} onClick={() => link(r)}><Link2 size={13} /> ربط بطلب</button>}
        <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy !== null} onClick={() => accept(r)}><Check size={13} /> اعتماد مبلغ الكشف</button>
        {r.orderId && r.amount > 0 && <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy !== null} onClick={() => system(r)}><Check size={13} /> اعتماد مبلغ النظام</button>}
        {!r.orderId && <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy !== null} onClick={() => ignore(r)}><X size={13} /> إلغاء</button>}
      </>}</div>
    </article>)}</div>
  </section>;
}
