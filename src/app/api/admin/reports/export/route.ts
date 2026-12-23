import { NextRequest } from 'next/server';
import { and, desc, gte, isNotNull, isNull, lte } from 'drizzle-orm';
import { db } from '@/db';
import { courierStatementRows, expenses, inventoryBatches, orders, products, productVariants } from '@/db/schema';
import { requireAdminSection } from '@/lib/admin-auth';
import { collectionSummary, splitOrder, storeDue } from '@/lib/collection';
import { lineMoney, orderMoney, summarize } from '@/lib/finance';
import { baghdadDayKey, isRecognizedIn, ordersTouchingRange, recognizedAt, reportRange } from '@/lib/report-period';

const SOURCE: Record<string, string> = { website: 'الموقع', instagram: 'إنستغرام', whatsapp: 'واتساب', facebook: 'فيسبوك', phone: 'هاتف', store: 'المتجر', other: 'أخرى', tiktok: 'تيك توك', manual: 'يدوي', wholesale: 'جملة' };
const METHOD: Record<string, string> = { cash: 'نقداً', bank_transfer: 'تحويل بنكي', electronic: 'إلكتروني', cod: 'عند الاستلام', credit: 'آجل (جملة)' };
const EXPENSE: Record<string, string> = { marketing: 'تسويق', advertising: 'إعلانات', packaging: 'تغليف', salary: 'رواتب', rent: 'إيجار', software: 'برامج', delivery: 'توصيل', photography: 'تصوير', operations: 'تشغيل', other: 'أخرى' };

const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const cell = (v: unknown) => `<Cell><Data ss:Type="${typeof v === 'number' ? 'Number' : 'String'}">${esc(v)}</Data></Cell>`;
const row = (vals: unknown[]) => `<Row>${vals.map(cell).join('')}</Row>`;
const sheet = (name: string, headers: string[], rows: unknown[][]) => `<Worksheet ss:Name="${esc(name)}"><Table><Row>${headers.map(h => `<Cell ss:StyleID="Header"><Data ss:Type="String">${esc(h)}</Data></Cell>`).join('')}</Row>${rows.map(row).join('')}</Table></Worksheet>`;
const r = Math.round;

/** The Excel file: the same orders and the same formulas as the Reports page, order by order. */
export async function GET(req: NextRequest) {
  const actor = await requireAdminSection('finance', 'view');
  if (!actor) return new Response('Forbidden', { status: 403 });
  const sp = req.nextUrl.searchParams;
  const { from, to } = reportRange(sp.get('period') || '30d', sp.get('from') || undefined, sp.get('to') || undefined);
  const [os, ps, vs, bs, es, open] = await Promise.all([
    db.select().from(orders).where(ordersTouchingRange(from, to)).orderBy(desc(orders.createdAt)).limit(30000),
    db.select().from(products), db.select().from(productVariants), db.select().from(inventoryBatches),
    db.select().from(expenses).where(and(gte(expenses.expenseDate, from), lte(expenses.expenseDate, to))).orderBy(desc(expenses.expenseDate)),
    db.select({ orderId: courierStatementRows.orderId }).from(courierStatementRows).where(and(isNotNull(courierStatementRows.orderId), isNull(courierStatementRows.resolvedAt))),
  ]);
  const review = new Set(open.map(x => x.orderId!));
  const productOf = new Map(ps.map(p => [p.id, p])), variantOf = new Map(vs.map(v => [v.id, v]));
  const live = os.filter(o => isRecognizedIn(o, from, to)).sort((a, b) => recognizedAt(b).getTime() - recognizedAt(a).getTime());
  const m = summarize(live), c = collectionSummary(live, review);
  const operating = es.reduce((s, e) => s + e.amountIqd, 0);

  const agg = new Map<string, { product: string; color: string; units: number; revenue: number; cost: number; profit: number; orders: Set<number> }>();
  const orderRows = live.map(o => {
    const om = orderMoney(o), received = splitOrder(o, review).received ?? 0, due = storeDue(o);
    for (const line of lineMoney(o)) {
      const key = `${line.item.productId || line.item.name || 'unknown'}::${line.item.variantId || line.item.color || ''}`;
      const p = productOf.get(line.item.productId || ''), v = line.item.variantId ? variantOf.get(line.item.variantId) : undefined;
      const a = agg.get(key) ?? { product: p?.nameAr || p?.name || line.item.name || '—', color: line.item.color || v?.nameAr || v?.name || '', units: 0, revenue: 0, cost: 0, profit: 0, orders: new Set<number>() };
      a.units += line.units; a.revenue += line.revenue; a.cost += line.cost ?? 0; a.profit += line.profit ?? 0; a.orders.add(o.id); agg.set(key, a);
    }
    return [o.reference, baghdadDayKey(o.createdAt), baghdadDayKey(recognizedAt(o)), o.name, SOURCE[o.source] ?? o.source, METHOD[o.paymentMethod] ?? o.paymentMethod, om.units, r(om.revenue), r(om.discounts), r(om.cogs), r(om.deliveryCost), om.gatewayFees, r(om.profit), o.shippingCents, o.totalCents, due, received, due - received];
  });
  const total = (i: number) => orderRows.reduce((s, x) => s + (x[i] as number), 0);
  if (orderRows.length) orderRows.push(['المجموع', '', '', `${orderRows.length} طلب`, '', '', ...Array.from({ length: 12 }, (_, i) => total(i + 6))]);

  const summary: unknown[][] = [
    ['من', baghdadDayKey(from)], ['إلى', baghdadDayKey(to)], ['الأساس', 'الطلبات المُسلّمة خلال الفترة بتاريخ التسليم'], ['', ''],
    ['طلبات مُسلّمة', m.orders], ['قطع مباعة', m.units], ['', ''],
    ['المبيعات قبل الخصم', m.grossSales], ['ناقص الخصومات', m.discounts], ['= إيراد المنتجات', m.revenue],
    ['ناقص تكلفة البضاعة', m.cogs], ['ناقص مبيعات بدون كلفة مسجلة', m.unknownCostRevenue], ['ناقص توصيل على حسابي', m.deliveryCost], ['ناقص عمولة القاصة', m.gatewayFees],
    ['= إجمالي الربح', m.profit], ['ناقص المصاريف التشغيلية', operating], ['= صافي الربح', m.profit - operating], ['', ''],
    ['المستحق إلك من هاي المبيعات', c.due], ['وصلك', c.places.received.amount], ['عند شركة التوصيل', c.places.courier.amount], ['آجل على زبائن الجملة', c.places.credit.amount], ['بانتظار التحويل', c.places.transfer.amount], ['فرق بكشف الشركة يحتاج قرار', c.places.review.amount], ['', ''],
    ['قيمة المخزون الحالي بسعر الشراء', bs.reduce((s, b) => s + (b.purchaseCostIqd ?? 0) * b.quantityRemaining, 0)],
  ];
  const productRows = [...agg.values()].sort((a, b) => b.units - a.units).map(a => [a.product, a.color, a.units, a.orders.size, r(a.revenue), r(a.cost), r(a.profit), a.revenue ? r((a.profit / a.revenue) * 1000) / 10 : 0]);
  const methodRows = c.methods.map(x => [METHOD[x.method] ?? x.method, x.orders, x.due, x.received, x.due - x.received]);
  const expenseRows = es.map(e => [baghdadDayKey(e.expenseDate), e.description, EXPENSE[e.category] ?? e.category, e.amountIqd]);
  const inventoryRows = bs.map(b => { const v = variantOf.get(b.variantId), p = v ? productOf.get(v.productId) : undefined; return [p?.nameAr || p?.name || '—', v?.nameAr || v?.name || '', b.batchNumber, b.quantityReceived, b.quantityRemaining, b.purchaseCostIqd ?? '', b.purchaseCostIqd == null ? '' : b.purchaseCostIqd * b.quantityRemaining, baghdadDayKey(b.receivedAt)]; });

  const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="Header"><Font ss:Bold="1"/></Style></Styles>${[
    sheet('الملخص', ['البند', 'القيمة'], summary),
    sheet('الطلبات', ['رقم الطلب', 'تاريخ الطلب', 'تاريخ التسليم', 'الزبون', 'المصدر', 'طريقة الدفع', 'القطع', 'إيراد المنتجات', 'الخصم', 'تكلفة البضاعة', 'توصيل على حسابي', 'عمولة القاصة', 'الربح', 'أجور التوصيل على الزبون', 'يدفع الزبون', 'المستحق إلك', 'وصلك', 'الباقي'], orderRows),
    sheet('المصاريف', ['التاريخ', 'الوصف', 'النوع', 'المبلغ'], expenseRows),
    sheet('التحصيل', ['طريقة الدفع', 'الطلبات', 'المستحق إلك', 'وصلك', 'الباقي'], methodRows),
    sheet('المنتجات', ['المنتج', 'اللون', 'القطع المباعة', 'الطلبات', 'الإيراد', 'التكلفة', 'الربح قبل التوصيل والعمولة', 'هامش الربح %'], productRows),
    sheet('المخزون', ['المنتج', 'اللون', 'الدفعة', 'المستلم', 'المتبقي', 'كلفة القطعة', 'قيمة المتبقي', 'تاريخ الاستلام'], inventoryRows),
  ].join('')}</Workbook>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/vnd.ms-excel; charset=utf-8', 'Content-Disposition': `attachment; filename="UR-report-${baghdadDayKey(from)}-${baghdadDayKey(to)}.xls"` } });
}
