'use client';
import { Clock, UserRound } from 'lucide-react';
import { useLanguage } from '@/components/language-provider';
import { accountNames, fulfillmentNames, paymentMethodNames } from '@/lib/accounts-rules';
import { orderStatusT, orderT } from '@/lib/i18n';
import type { ActorType, OrderChange } from '@/lib/order-changes';
import type { OrderEvent } from './orders-client';
import { when } from './ui';
import './order-timeline.css';

const FIELDS: Record<string, [ar: string, en: string]> = {
  status: ['الحالة', 'Status'], itemAdded: ['انضاف منتج', 'Product added'], itemRemoved: ['انحذف منتج', 'Product removed'], itemQuantity: ['العدد', 'Quantity'], itemPrice: ['سعر القطعة', 'Unit price'],
  discount: ['الخصم', 'Discount'], shipping: ['أجور التوصيل على الزبون', 'Delivery charged'], total: ['المبلغ الكلي', 'Total'],
  paymentMethod: ['طريقة الدفع', 'Payment method'], paymentStatus: ['حالة الدفع', 'Payment status'], paid: ['المبلغ المدفوع', 'Amount paid'], paidTo: ['وين دخلت الفلوس', 'Received in'],
  fulfillment: ['التسليم', 'Handover'], courier: ['شركة التوصيل', 'Delivery company'], courierFee: ['أجور الشركة', 'Company fee'], settlement: ['رقم كشف التسوية', 'Settlement no.'], tracking: ['رقم الوصل', 'Waybill no.'],
  name: ['الاسم', 'Name'], phone: ['الهاتف', 'Phone'], altPhone: ['الهاتف البديل', 'Second phone'], email: ['البريد', 'Email'], governorate: ['المحافظة', 'Governorate'], city: ['المدينة', 'City'], address: ['العنوان', 'Address'], landmark: ['نقطة دالة', 'Landmark'],
  source: ['مصدر الطلب', 'Source'], sourceNote: ['ملاحظة المصدر', 'Source note'], customerNote: ['ملاحظة الزبون', 'Customer note'], adminNote: ['ملاحظة داخلية', 'Internal note'],
};
const MONEY = new Set(['itemPrice', 'discount', 'shipping', 'total', 'paid', 'courierFee']);
const PAYMENT_AR: Record<string, string> = { unpaid: 'غير مدفوع', paid: 'مدفوع', refunded: 'مسترجع', partial: 'مدفوع جزئياً' };
const SOURCE_AR: Record<string, string> = { website: 'الموقع', instagram: 'إنستغرام', whatsapp: 'واتساب', facebook: 'فيسبوك', tiktok: 'تيك توك', phone: 'اتصال', store: 'المحل', other: 'أخرى', wholesale: 'جملة' };
const ACTORS: Record<ActorType, [ar: string, en: string]> = { owner: ['حساب المالك', 'Owner account'], user: ['موظف', 'Team member'], customer: ['الزبون', 'Customer'], system: ['النظام تلقائياً', 'System'] };

function valueText(field: string, value: OrderChange['from'], ar: boolean) {
  if (value === null) return ar ? 'فارغ' : 'empty';
  if (MONEY.has(field)) return `${typeof value === 'number' ? value.toLocaleString('en-US') : value} ${ar ? 'د.ع' : 'IQD'}`;
  const key = String(value);
  if (field === 'status') return orderStatusT(key, ar ? 'ar' : 'en');
  if (!ar) return key;
  const names: Record<string, Record<string, string>> = { paymentMethod: paymentMethodNames, paymentStatus: PAYMENT_AR, paidTo: accountNames, fulfillment: fulfillmentNames, source: SOURCE_AR };
  return names[field]?.[key] ?? key;
}

function ChangeRow({ change, ar }: { change: OrderChange; ar: boolean }) {
  const label = FIELDS[change.field]?.[ar ? 0 : 1] ?? change.field;
  const from = <del><bdi>{valueText(change.field, change.from, ar)}</bdi></del>, to = <ins><bdi>{valueText(change.field, change.to, ar)}</bdi></ins>;
  return <li><b>{label}{change.item && <> · <bdi>{change.item}</bdi></>}</b><em>
    {change.field === 'itemAdded' || (change.field === 'itemPrice' && change.from === null) ? to : change.field === 'itemRemoved' ? from : <>{from}<i aria-label={ar ? 'صار' : 'became'}>{ar ? '←' : '→'}</i>{to}</>}
  </em></li>;
}

/** The order's history, newest first: when, who, and each field before and after. */
export function OrderTimeline({ events }: { events: OrderEvent[] }) {
  const { language } = useLanguage(); const ar = language === 'ar';
  return <section className="admin-card"><div className="admin-card-heading"><h2><Clock size={16} />{orderT('Timeline', language)}</h2></div>
    <ol className="admin-timeline ot-list">{[...events].reverse().map(event => {
      const actor = event.actorType ? ACTORS[event.actorType] : null;
      const plainEdit = event.message === 'Order details updated';
      // The status row below already says "Order shipped" and its waybill number.
      const said = event.message.startsWith('Order ') && !!event.changes?.some(c => c.field === 'status');
      return <li key={event.id}>
        <span>{when(event.createdAt)}</span>
        <div className="ot-head"><strong>{event.type}</strong>{actor && <span className={`ot-actor ${event.actorType}`} data-raw><UserRound size={12} />{event.actorType === 'user' && event.actorName ? event.actorName : actor[ar ? 0 : 1]}</span>}</div>
        {!plainEdit && !said && <p>{event.message}</p>}
        {plainEdit && !event.changes && <p className="ot-old" data-raw>{ar ? 'تعديل قديم: ما محفوظ منو سواه ولا شنو تغير.' : 'Older edit: who made it and what changed were not recorded.'}</p>}
        {!!event.changes?.length && <ul className="ot-changes" data-raw>{event.changes.map((change, i) => <ChangeRow key={i} change={change} ar={ar} />)}</ul>}
      </li>;
    })}</ol>
  </section>;
}
