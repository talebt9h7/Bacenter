'use client';
import { TrendingUp } from 'lucide-react';
import type { estimateProfit } from '@/lib/profit-estimate';

const num = (v: number) => new Intl.NumberFormat('en-US').format(Math.round(v));

/** Owner-only: what this order earns after the discount, and how far the discount can go before a loss. */
export function ProfitBox({ p, onMaxDiscount, deliveryCost = 0, gatewayFee = 0 }: { p: ReturnType<typeof estimateProfit>; onMaxDiscount?: (value: number) => void; /** Delivery the store pays, and the gateway's commission: both come off the profit, as in the reports. */ deliveryCost?: number; gatewayFee?: number }) {
  if (!p.revenue) return null;
  const profit = p.profit - deliveryCost - gatewayFee, maxDiscount = Math.max(0, p.maxDiscount - deliveryCost - gatewayFee);
  const loss = profit < 0, noCost = p.unknown > 0 && p.cost === 0;
  return <section className={`pf-box${loss ? ' is-loss' : ''}`} aria-label="ربح الطلب">
    <h4><TrendingUp size={15} /> ربحك من هذا الطلب <small>(للإدارة فقط)</small></h4>
    {noCost ? <p className="pf-note">ما مسجلة كلفة شراء لهذي المنتجات، فما أگدر أحسب الربح. سجّل الكلفة من «المشتريات» أو «المخزون».</p> : <>
      <dl>
        <div><dt>كلفة المنتجات</dt><dd>{num(p.cost)} د.ع</dd></div>
        <div><dt>الربح قبل الخصم</dt><dd>{num(p.profitBefore)} د.ع</dd></div>
        {p.discount > 0 && <div><dt>الخصم</dt><dd className="pf-minus"><bdi dir="ltr">−{num(p.discount)}</bdi> د.ع</dd></div>}
        {deliveryCost > 0 && <div><dt>توصيل على حسابي</dt><dd className="pf-minus"><bdi dir="ltr">−{num(deliveryCost)}</bdi> د.ع</dd></div>}
        {gatewayFee > 0 && <div><dt>عمولة القاصة</dt><dd className="pf-minus"><bdi dir="ltr">−{num(gatewayFee)}</bdi> د.ع</dd></div>}
      </dl>
      <div className="pf-total"><span>{loss ? 'خسارة' : 'صافي الربح'}</span><strong><bdi dir="ltr">{loss ? '−' : ''}{num(Math.abs(profit))}</bdi> د.ع</strong></div>
      <div className="pf-max"><span>أقصى خصم بدون خسارة</span><b>{num(maxDiscount)} د.ع</b>{onMaxDiscount && maxDiscount > 0 && <button type="button" onClick={() => onMaxDiscount(maxDiscount)}>تطبيق</button>}</div>
      {p.unknown > 0 && <p className="pf-note">{p.unknown} قطعة ما إلها كلفة مسجلة، فما محسوبة بالربح.</p>}
    </>}
  </section>;
}
