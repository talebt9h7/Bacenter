import { createHash } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNotNull, isNull, min, ne, sql } from 'drizzle-orm';
import { db } from '@/db';
import { courierSettlements, courierStatementRows, courierStatements, couriers, moneyMovements, orders, wholesalePayments } from '@/db/schema';
import { logOrderEvent } from '@/lib/order-history';
import { AccountsError, deleteSettlement } from './accounts';
import { courierNet, type MoneyAccount } from './accounts-rules';
import { compareRow, DELIVERABLE, expectedAmount, matchStatement, type MatchedRow, type ParsedStatement, type RowKind } from './courier-statement';
import { normalizeIraqPhone } from './iraq';
import { clearMemo } from './memo-cache';
import { orderProductProfit } from './orders';
import { lineSearch } from './statement-search';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Order = typeof orders.$inferSelect;
type Row = typeof courierStatementRows.$inferSelect;
const fmt = (v: number) => v.toLocaleString('en-US');
const baghdadDay = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
const sum = (rows: MatchedRow[], kinds: RowKind[]) => rows.filter(r => kinds.includes(r.kind)).reduce((s, r) => s + r.amount - r.fee, 0);

async function load(tx: Tx | typeof db, courierId: number, parsed: ParsedStatement) {
  const [courier] = await tx.select().from(couriers).where(eq(couriers.id, courierId));
  if (!courier) throw new AccountsError('شركة التوصيل غير موجودة.');
  const [before] = await tx.select({ settlementId: courierStatements.settlementId }).from(courierStatements).where(and(eq(courierStatements.courierId, courierId), eq(courierStatements.statementNo, parsed.statementNo)));
  if (before) throw new AccountsError(`هذا الكشف مسجل من قبل، كشف رقم ${before.settlementId}.`);
  const open = await tx.select().from(orders).where(and(ne(orders.source, 'wholesale'), eq(orders.fulfillment, 'courier'), isNull(orders.settlementId), sql`(${orders.courierId} = ${courierId} or ${orders.courierId} is null)`, sql`not exists (select 1 from ${courierStatementRows} r where r.order_id = ${orders.id} and r.resolved_at is null and r.kind = 'diff')`));
  const [first] = await tx.select({ at: min(orders.createdAt) }).from(orders).where(ne(orders.source, 'wholesale'));
  const waybills = parsed.rows.map(r => r.waybill);
  const known = waybills.length ? await tx.select({ waybill: courierStatementRows.waybill }).from(courierStatementRows).where(inArray(courierStatementRows.waybill, waybills)) : [];
  const rows = matchStatement(parsed.rows, open, { firstOrderDay: first?.at ? baghdadDay(first.at) : null, knownWaybills: new Set(known.map(k => k.waybill)) });
  // What the owner reviewed must be exactly what gets saved.
  const digest = createHash('sha256').update(JSON.stringify([courierId, parsed.statementNo, parsed.net, rows.map(r => [r.waybill, r.kind, r.reason, r.order?.id ?? 0, r.order?.status ?? '', r.amount, r.fee])])).digest('hex');
  return { courier, rows, open, digest };
}

/** Reads and matches a statement without saving anything. */
export async function previewStatement(courierId: number, parsed: ParsedStatement) {
  const { rows, open, digest } = await load(db, courierId, parsed);
  const matched = new Set(rows.flatMap(r => r.order ? [r.order.id] : []));
  const lastDay = parsed.rows.reduce((d, r) => r.date > d ? r.date : d, '');
  const missing = open.filter(o => o.status === 'delivered' && !matched.has(o.id) && o.paymentMethod === 'cod' && baghdadDay(o.createdAt) <= lastDay)
    .map(o => ({ id: o.id, reference: o.reference, name: o.name, phone: o.phone, total: o.totalCents, day: baghdadDay(o.createdAt) })).sort((a, b) => a.day.localeCompare(b.day));
  const invoices = await db.select({ id: orders.id, reference: orders.reference, name: orders.name, remaining: sql<number>`${orders.totalCents} - ${orders.paidCents}`.mapWith(Number) }).from(orders)
    .where(and(eq(orders.source, 'wholesale'), sql`${orders.status} not in ('cancelled','returned')`, sql`${orders.totalCents} > ${orders.paidCents}`)).orderBy(asc(orders.createdAt));
  return {
    digest, statementNo: parsed.statementNo, statementAt: parsed.statementAt, gross: parsed.gross, fees: parsed.fees, net: parsed.net, oldNet: sum(rows, ['old']),
    toDeliver: rows.filter(r => r.kind === 'match' && r.order && r.order.status !== 'delivered').length,
    rows: rows.map(({ order, ...r }) => ({ ...r, order: order && { id: order.id, reference: order.reference, name: order.name, status: order.status, paymentMethod: order.paymentMethod, total: order.totalCents } })),
    missing, invoices,
  };
}
export type StatementPreview = Awaited<ReturnType<typeof previewStatement>>;

const snapshot = (o: Order) => ({ status: o.status, courierId: o.courierId, courierFeeIqd: o.courierFeeIqd, paymentStatus: o.paymentStatus, paidTo: o.paidTo, paidAt: o.paidAt?.toISOString() ?? null, trackingNumber: o.trackingNumber, deliveredAt: o.deliveredAt?.toISOString() ?? null, profitIqd: o.profitIqd });
type Snapshot = ReturnType<typeof snapshot>;
type Closing = { courierId: number; settlementId: number; statementAt: Date; account: string; settledAt: Date; waybill: string; fee: number };

/** Ticks one order off: delivered, the company's real fee, the waybill number, and its cash received. */
async function closeOrder(tx: Tx, o: Order, c: Closing) {
  const opening = o.status !== 'delivered';
  // Confirmed/processing/shipped orders already hold their stock, so delivering them moves no units.
  if (!DELIVERABLE.includes(o.status)) throw new AccountsError(`الطلب ${o.reference} حالته ما تسمح بالتسوية.`);
  const cod = o.paymentMethod === 'cod';
  await tx.update(orders).set({
    settlementId: c.settlementId, courierId: c.courierId, courierFeeIqd: c.fee, trackingNumber: o.trackingNumber || c.waybill, updatedAt: new Date(),
    ...(opening ? { status: 'delivered', deliveredAt: c.statementAt, profitIqd: orderProductProfit(o.items as never, Number(o.discountCents || 0)) } : {}),
    ...(cod ? { paymentStatus: 'paid', paidTo: c.account, paidAt: c.settledAt } : {}),
  }).where(eq(orders.id, o.id));
  await logOrderEvent(tx, { orderId: o.id, type: opening ? 'delivered' : 'payment', message: `Courier statement ${c.settlementId} · waybill ${c.waybill}` }, { before: o });
}

export type ConfirmInput = { courierId: number; digest: string; receivedIqd: number; account: MoneyAccount; settledAt: Date; note: string | null; fileName: string | null; oldInvoiceId: number | null };

/** Saves the reviewed statement: one settlement, its lines, the ticked orders and the old-system part. */
export async function confirmStatement(parsed: ParsedStatement, input: ConfirmInput) {
  clearMemo('stats:');
  return db.transaction(async tx => {
    // One statement at a time per company, so two clicks can't save it twice.
    await tx.select({ id: couriers.id }).from(couriers).where(eq(couriers.id, input.courierId)).for('update');
    const { rows, digest } = await load(tx, input.courierId, parsed);
    if (digest !== input.digest) throw new AccountsError('تغيرت الطلبات بعد ما راجعت الكشف. ارفعه من جديد وراجعه.');
    const oldNet = sum(rows, ['old']), received = input.receivedIqd - oldNet;
    if (received < 0) throw new AccountsError(`المبلغ المستلم أقل من حصة السستم القديم (${fmt(oldNet)}).`);
    const statementAt = new Date(parsed.statementAt);
    const [settlement] = await tx.insert(courierSettlements).values({ courierId: input.courierId, expectedIqd: parsed.net - oldNet, receivedIqd: received, account: input.account, settledAt: input.settledAt, note: input.note || `كشف الشركة ${parsed.statementNo}` }).returning();

    let oldPaymentId: number | null = null, oldMovementId: number | null = null;
    if (oldNet > 0 && input.oldInvoiceId) {
      const [invoice] = await tx.select().from(orders).where(and(eq(orders.id, input.oldInvoiceId), eq(orders.source, 'wholesale'))).for('update');
      if (!invoice || invoice.status === 'cancelled' || invoice.status === 'returned') throw new AccountsError('فاتورة السستم القديم غير موجودة.');
      if (oldNet > invoice.totalCents - invoice.paidCents) throw new AccountsError(`المتبقي على الفاتورة ${invoice.reference} أقل من ${fmt(oldNet)}.`);
      const paid = invoice.paidCents + oldNet;
      const [payment] = await tx.insert(wholesalePayments).values({ orderId: invoice.id, amountIqd: oldNet, note: `شركة التوصيل · طلبات السستم القديم · كشف ${settlement.id}`, account: input.account, createdAt: input.settledAt }).returning();
      await tx.update(orders).set({ paidCents: paid, paymentStatus: paid >= invoice.totalCents ? 'paid' : 'partial', updatedAt: new Date() }).where(eq(orders.id, invoice.id));
      await logOrderEvent(tx, { orderId: invoice.id, type: 'payment', message: `Payment received · ${oldNet} IQD · courier statement ${settlement.id}` }, { before: invoice });
      oldPaymentId = payment.id;
    } else if (oldNet) {
      const [movement] = await tx.insert(moneyMovements).values({ kind: 'opening', fromAccount: oldNet < 0 ? input.account : null, toAccount: oldNet > 0 ? input.account : null, amountIqd: Math.abs(oldNet), movedAt: input.settledAt, note: `طلبات السستم القديم · كشف ${settlement.id}` }).returning();
      oldMovementId = movement.id;
    }

    const [statement] = await tx.insert(courierStatements).values({ courierId: input.courierId, settlementId: settlement.id, statementNo: parsed.statementNo, statementAt, fileName: input.fileName, grossIqd: parsed.gross, feesIqd: parsed.fees, netIqd: parsed.net, oldNetIqd: oldNet, oldPaymentId, oldMovementId }).returning();
    const ids = rows.flatMap(r => r.kind === 'match' && r.order ? [r.order.id] : []);
    const full = new Map((ids.length ? await tx.select().from(orders).where(inArray(orders.id, ids)).for('update') : []).map(o => [o.id, o]));
    const now = new Date();
    for (const r of rows) {
      const o = r.kind === 'match' && r.order ? full.get(r.order.id) : undefined;
      if (o) {
        if (o.settlementId) throw new AccountsError(`الطلب ${o.reference} داخل بكشف سابق.`);
        await closeOrder(tx, o, { courierId: input.courierId, settlementId: settlement.id, statementAt, account: input.account, settledAt: input.settledAt, waybill: r.waybill, fee: r.fee });
      }
    }
    await tx.insert(courierStatementRows).values(rows.map(r => {
      const o = r.kind === 'match' && r.order ? full.get(r.order.id) : undefined, done = r.kind === 'match' || r.kind === 'old';
      return { statementId: statement.id, serial: r.serial, waybill: r.waybill, phone: r.phone, governorate: r.governorate, rowDate: r.date, amountIqd: r.amount, oldAmountIqd: r.oldAmount, feeIqd: r.fee, note: r.note, kind: r.kind, reason: r.reason, orderId: r.order?.id ?? null, orderBefore: o ? snapshot(o) : null, resolvedAt: done ? now : null, resolution: done ? r.kind : null };
    }));
    return { settlementId: settlement.id, matched: ids.length, review: rows.filter(r => r.kind === 'diff' || r.kind === 'none' || r.kind === 'dup').length, net: parsed.net, oldNet };
  });
}

/** Puts an order back to how it was before a statement line closed it. */
async function restoreOrder(tx: Tx, o: Order, b: Snapshot, message: string) {
  const date = (v: string | null) => v ? new Date(v) : null;
  // An order returned or cancelled after the statement keeps its new status; only the link goes.
  const untouched = o.status === 'delivered';
  await tx.update(orders).set({ settlementId: null, updatedAt: new Date(), ...(untouched ? { status: b.status, courierId: b.courierId, courierFeeIqd: b.courierFeeIqd, paymentStatus: b.paymentStatus, paidTo: b.paidTo, paidAt: date(b.paidAt), trackingNumber: b.trackingNumber, deliveredAt: date(b.deliveredAt), ...(b.status === 'delivered' ? {} : { profitIqd: b.profitIqd }) } : {}) }).where(eq(orders.id, o.id));
  await logOrderEvent(tx, { orderId: o.id, type: untouched ? b.status : 'payment', message }, { before: o });
}

/** Deletes a settlement. When it came from a PDF, every order goes back to how it was before. */
export async function undoSettlement(settlementId: number) {
  const [statement] = await db.select().from(courierStatements).where(eq(courierStatements.settlementId, settlementId));
  if (!statement) return deleteSettlement(settlementId);
  clearMemo('stats:');
  return db.transaction(async tx => {
    const [settlement] = await tx.select().from(courierSettlements).where(eq(courierSettlements.id, settlementId)).for('update');
    if (!settlement) throw new AccountsError('الكشف غير موجود.');
    const lines = await tx.select().from(courierStatementRows).where(eq(courierStatementRows.statementId, statement.id));
    for (const line of lines) {
      if (line.movementId) await tx.delete(moneyMovements).where(eq(moneyMovements.id, line.movementId));
      if (!line.orderId || !line.orderBefore) continue;
      const [o] = await tx.select().from(orders).where(eq(orders.id, line.orderId)).for('update');
      if (!o || o.settlementId !== settlementId) continue;
      await restoreOrder(tx, o, line.orderBefore as Snapshot, `Courier statement ${settlementId} deleted`);
    }
    if (statement.oldMovementId) await tx.delete(moneyMovements).where(eq(moneyMovements.id, statement.oldMovementId));
    if (statement.oldPaymentId) {
      const [payment] = await tx.delete(wholesalePayments).where(eq(wholesalePayments.id, statement.oldPaymentId)).returning();
      if (payment) {
        const [invoice] = await tx.select().from(orders).where(eq(orders.id, payment.orderId)).for('update');
        const paid = Math.max(0, invoice.paidCents - payment.amountIqd);
        await tx.update(orders).set({ paidCents: paid, paymentStatus: paid <= 0 ? 'unpaid' : paid >= invoice.totalCents ? 'paid' : 'partial', updatedAt: new Date() }).where(eq(orders.id, invoice.id));
        await logOrderEvent(tx, { orderId: invoice.id, type: 'payment', message: `Courier statement ${settlementId} deleted` }, { before: invoice });
      }
    }
    await tx.delete(courierSettlements).where(eq(courierSettlements.id, settlementId));
    return settlement;
  });
}

/** Separates a line's reason from the difference left on the company when the store's amount stands. */
const KEPT = ' · ';
export type RowAction = { action: 'recheck' } | { action: 'link'; reference: string } | { action: 'accept' } | { action: 'system' } | { action: 'ignore' } | { action: 'reopen' };

/** Settles one line that needed review, after the order was corrected, linked, or the difference accepted. */
export async function resolveRow(rowId: number, input: RowAction) {
  clearMemo('stats:');
  return db.transaction(async tx => {
    const [line] = await tx.select().from(courierStatementRows).where(eq(courierStatementRows.id, rowId)).for('update');
    if (!line) throw new AccountsError('الوصل غير موجود.');
    return input.action === 'reopen' ? reopenRow(tx, line) : settleRow(tx, line, input);
  });
}

async function settleRow(tx: Tx, line: Row, input: Exclude<RowAction, { action: 'reopen' }>) {
  const rowId = line.id;
  if (line.resolvedAt) throw new AccountsError('هذا الوصل محلول من قبل.');
  if (input.action === 'ignore') {
    // Already counted elsewhere in the store: close the line and touch neither an order nor a balance.
    if (line.orderId) throw new AccountsError('هذا الوصل إله طلب. صحّح الطلب واضغط «إعادة فحص»، أو اعتمد مبلغ الكشف.');
    await tx.update(courierStatementRows).set({ resolvedAt: new Date(), resolution: 'ignore' }).where(eq(courierStatementRows.id, rowId));
    return { resolved: true, message: 'انلغى الوصل من المراجعة. ما تغيّر أي طلب ولا حساب.' };
  }
  const [statement] = await tx.select().from(courierStatements).where(eq(courierStatements.id, line.statementId));
  const [settlement] = await tx.select().from(courierSettlements).where(eq(courierSettlements.id, statement.settlementId));
  let order: Order | undefined;
  if (input.action === 'link') {
    order = await linkable(tx, rowId, input.reference);
  } else if (line.orderId) [order] = await tx.select().from(orders).where(eq(orders.id, line.orderId)).for('update');
  if (order?.settlementId) throw new AccountsError(`الطلب ${order.reference} داخل بكشف رقم ${order.settlementId}.`);
  if (order?.courierId && order.courierId !== statement.courierId) throw new AccountsError(`الطلب ${order.reference} تابع لشركة ثانية.`);

  const closing = { courierId: statement.courierId, settlementId: settlement.id, statementAt: statement.statementAt, account: settlement.account, settledAt: settlement.settledAt, waybill: line.waybill, fee: line.feeIqd };
  const result = order ? compareRow({ amount: line.amountIqd }, order) : null;
  if (order && result?.kind === 'match') {
    await closeOrder(tx, order, closing);
    await tx.update(courierStatementRows).set({ kind: 'match', reason: '', orderId: order.id, orderBefore: snapshot(order), resolvedAt: new Date(), resolution: input.action }).where(eq(courierStatementRows.id, rowId));
    return { resolved: true, message: `الوصل صار مطابق ويه ${order.reference}.` };
  }
  if (input.action !== 'accept' && input.action !== 'system') {
    if (order && result) await tx.update(courierStatementRows).set({ kind: 'diff', reason: result.reason, orderId: order.id }).where(eq(courierStatementRows.id, rowId));
    return { resolved: false, message: order && result ? `بعده مختلف: ${result.reason}.` : 'ما إله طلب. اربطه برقم الطلب أو اعتمد الفرق.' };
  }
  if (input.action === 'system') {
    if (!order) throw new AccountsError('هذا الوصل ما إله طلب بالنظام. اضغط «إلغاء» إذا محسوب من قبل.');
    if (!line.amountIqd && order.paymentMethod === 'cod') throw new AccountsError('الشركة ما سلمت أي مبلغ عن هذا الطلب، فما يصير «مستلم». خليه بالمراجعة لحد ما ينحل.');
  }
  // 'accept': the company's figure stands, and the rest leaves its balance as an adjustment.
  // 'system': the store's figure stands, and the rest stays on the company's balance.
  const settles = !!order && DELIVERABLE.includes(order.status);
  if (order && !settles && order.status !== 'returned' && order.status !== 'cancelled') throw new AccountsError(`أكّد الطلب ${order.reference} أول.`);
  const owed = !order ? 0 : settles ? courierNet({ ...order, status: 'delivered', paymentStatus: 'unpaid', settlementId: null, courierId: statement.courierId, courierFeeIqd: line.feeIqd }) : courierNet({ ...order, settlementId: null });
  const extra = owed - (line.amountIqd - line.feeIqd);
  let movementId: number | null = null;
  if (extra && input.action === 'accept') {
    const account = `courier:${statement.courierId}`;
    const [movement] = await tx.insert(moneyMovements).values({ kind: 'adjustment', fromAccount: extra > 0 ? account : null, toAccount: extra < 0 ? account : null, amountIqd: Math.abs(extra), movedAt: settlement.settledAt, note: `فرق وصل ${line.waybill}${order ? ` · ${order.reference}` : ''}` }).returning();
    movementId = movement.id;
  }
  if (order && settles) await closeOrder(tx, order, closing);
  await tx.update(courierStatementRows).set({ orderBefore: order && settles ? snapshot(order) : null, movementId, resolvedAt: new Date(), resolution: input.action, ...(input.action === 'system' && extra ? { reason: `${line.reason}${KEPT}${extra > 0 ? 'باقي على الشركة' : 'زايد من الشركة'} ${fmt(Math.abs(extra))}` } : {}) }).where(eq(courierStatementRows.id, rowId));
  if (input.action === 'accept') return { resolved: true, message: 'اعتمدت مبلغ الكشف وانسد الوصل.' };
  return { resolved: true, message: extra > 0 ? `اعتمدت مبلغ النظام. ${fmt(extra)} باقية بحساب الشركة.` : extra < 0 ? `اعتمدت مبلغ النظام. ${fmt(-extra)} زايدة للشركة بحسابها.` : 'اعتمدت مبلغ النظام وانسد الوصل.' };
}

/** A courier order by its number, not yet tied to another waybill. */
async function linkable(tx: Tx, rowId: number, reference: string) {
  const [order] = await tx.select().from(orders).where(and(ne(orders.source, 'wholesale'), eq(orders.fulfillment, 'courier'), sql`upper(${orders.reference}) = ${reference.trim().toUpperCase()}`)).for('update');
  if (!order) throw new AccountsError('ما لكيت طلب توصيل بهذا الرقم.');
  const [taken] = await tx.select({ id: courierStatementRows.id }).from(courierStatementRows).where(and(eq(courierStatementRows.orderId, order.id), ne(courierStatementRows.id, rowId)));
  if (taken) throw new AccountsError(`الطلب ${order.reference} مربوط بوصل ثاني.`);
  return order;
}

/** Takes back whatever closed a line: its order returns to how it was and its adjustment is removed. */
async function undoRow(tx: Tx, line: Row) {
  if (line.orderId) {
    const [statement] = await tx.select().from(courierStatements).where(eq(courierStatements.id, line.statementId));
    const [o] = await tx.select().from(orders).where(eq(orders.id, line.orderId)).for('update');
    if (o && o.settlementId === statement.settlementId) {
      if (!line.orderBefore) throw new AccountsError(`ما محفوظة حالة الطلب ${o.reference} قبل الكشف، فما يصير يتغير من هنا.`);
      await restoreOrder(tx, o, line.orderBefore as Snapshot, `Courier waybill ${line.waybill} back to review`);
    }
  }
  if (line.movementId) await tx.delete(moneyMovements).where(eq(moneyMovements.id, line.movementId));
  // A line that matched goes back as one to decide on, so it stays in the review list and out of new statements.
  const matched = line.kind === 'match';
  const [open] = await tx.update(courierStatementRows).set({ orderBefore: null, movementId: null, resolvedAt: null, resolution: null, ...(matched ? { kind: 'diff', reason: 'رجع للمراجعة' } : { reason: line.reason.split(KEPT)[0] }) }).where(eq(courierStatementRows.id, line.id)).returning();
  return open;
}

/** Puts a closed line back in the review list. */
async function reopenRow(tx: Tx, line: Row) {
  if (!line.resolvedAt || line.kind === 'old') throw new AccountsError('هذا الوصل ما ينرجع للمراجعة.');
  await undoRow(tx, line);
  return { resolved: true, message: 'رجع الوصل لقائمة المراجعة.' };
}

export type LineValues = { amount: number; fee: number; waybill: string; phone: string; governorate: string; note: string };
/** `then` says what to do when the corrected line still differs from the store's order. */
export type LineEdit = LineValues & { reference: string; then: 'review' | 'accept' | 'system' | 'ignore' };

/**
 * Corrects a saved line. Text fields change in place. A new amount, fee or order first takes back what the line
 * did, then compares it again, all in one transaction, so orders and balances always follow the line shown.
 * The money received with the statement never changes: a corrected amount moves the company's balance instead.
 */
export async function editRow(rowId: number, input: LineEdit) {
  clearMemo('stats:');
  return db.transaction(async tx => {
    const [line] = await tx.select().from(courierStatementRows).where(eq(courierStatementRows.id, rowId)).for('update');
    if (!line) throw new AccountsError('الوصل غير موجود.');
    const [statement] = await tx.select().from(courierStatements).where(eq(courierStatements.id, line.statementId));
    const [current] = line.orderId ? await tx.select().from(orders).where(eq(orders.id, line.orderId)) : [];
    const reference = input.reference.trim().toUpperCase();
    const relinked = reference !== (current?.reference.toUpperCase() ?? ''), renumbered = input.waybill !== line.waybill;
    const money = input.amount !== line.amountIqd || input.fee !== line.feeIqd;
    if (line.kind === 'old' && (money || relinked)) throw new AccountsError('هذا الوصل من السستم القديم، ومبلغه متسجل بحصة السستم القديم. تكدر تغير الهاتف والملاحظة ورقم الوصل بس.');
    if (line.kind === 'dup' && relinked && !renumbered) throw new AccountsError('هذا الوصل مكرر. صحّح رقم الوصل أول.');
    if (renumbered) {
      const [taken] = await tx.select({ settlementId: courierStatements.settlementId }).from(courierStatementRows).innerJoin(courierStatements, eq(courierStatements.id, courierStatementRows.statementId)).where(and(eq(courierStatements.courierId, statement.courierId), eq(courierStatementRows.waybill, input.waybill), ne(courierStatementRows.id, rowId)));
      if (taken) throw new AccountsError(`رقم الوصل ${input.waybill} موجود بكشف رقم ${taken.settlementId}.`);
    }

    // What the company printed is kept for every field that no longer matches it.
    const was: LineValues = { amount: line.amountIqd, fee: line.feeIqd, waybill: line.waybill, phone: line.phone, governorate: line.governorate, note: line.note };
    const printed: LineValues = { ...was, ...(line.original as Partial<LineValues> | null) };
    const original = Object.fromEntries((Object.keys(was) as (keyof LineValues)[]).filter(k => input[k] !== printed[k]).map(k => [k, printed[k]]));
    const changed = (Object.keys(was) as (keyof LineValues)[]).filter(k => input[k] !== was[k]).map(k => `${k}: ${was[k]} → ${input[k]}`);
    if (relinked) changed.push(`order: ${current?.reference ?? '—'} → ${reference || '—'}`);
    if (!changed.length) throw new AccountsError('ما غيّرت شي.');
    const values = { amountIqd: input.amount, feeIqd: input.fee, waybill: input.waybill, phone: input.phone, governorate: input.governorate, note: input.note, original: Object.keys(original).length ? original : null, editedAt: new Date() };

    if (!money && !relinked) {
      await tx.update(courierStatementRows).set({ ...values, ...(line.kind === 'dup' && renumbered ? { kind: 'none', reason: '' } : {}) }).where(eq(courierStatementRows.id, rowId));
      if (renumbered && current?.trackingNumber === line.waybill) {
        await tx.update(orders).set({ trackingNumber: input.waybill, updatedAt: new Date() }).where(eq(orders.id, current.id));
        await logOrderEvent(tx, { orderId: current.id, type: 'edited', message: 'Order details updated' }, { before: current });
      }
      return { resolved: !!line.resolvedAt, message: 'انحفظت التفاصيل. ما تغيّر أي حساب.', changed };
    }

    await undoRow(tx, line);
    const order = !relinked ? current : reference ? await linkable(tx, rowId, reference) : undefined;
    const bare = order ? {} : { kind: line.kind === 'dup' && !renumbered ? 'dup' : 'none', reason: line.kind === 'dup' && !renumbered ? line.reason : '' };
    let [next] = await tx.update(courierStatementRows).set({ ...values, orderId: order?.id ?? null, ...(order ? { kind: 'diff' } : bare) }).where(eq(courierStatementRows.id, rowId)).returning();
    const delta = input.amount - input.fee - (line.amountIqd - line.feeIqd);
    if (delta) await tx.update(courierSettlements).set({ expectedIqd: sql`${courierSettlements.expectedIqd} + ${delta}` }).where(eq(courierSettlements.id, statement.settlementId));
    let result = order ? await settleRow(tx, next, { action: 'recheck' }) : { resolved: false, message: 'الوصل هسه ما إله طلب، وصار بقائمة المراجعة.' };
    if (!result.resolved && input.then !== 'review') {
      [next] = await tx.select().from(courierStatementRows).where(eq(courierStatementRows.id, rowId));
      result = await settleRow(tx, next, { action: input.then });
    }
    return { ...result, message: `انحفظ التعديل. ${result.message}`, changed };
  });
}

const lineFields = { id: courierStatementRows.id, settlementId: courierStatements.settlementId, serial: courierStatementRows.serial, waybill: courierStatementRows.waybill, phone: courierStatementRows.phone, governorate: courierStatementRows.governorate, date: courierStatementRows.rowDate, amount: courierStatementRows.amountIqd, oldAmount: courierStatementRows.oldAmountIqd, fee: courierStatementRows.feeIqd, note: courierStatementRows.note, kind: courierStatementRows.kind, reason: courierStatementRows.reason, resolution: courierStatementRows.resolution, resolved: isNotNull(courierStatementRows.resolvedAt).mapWith(Boolean), original: sql<Partial<LineValues> | null>`${courierStatementRows.original}`, statementNo: courierStatements.statementNo, orderPhone: orders.phone, orderTotal: orders.totalCents, orderId: orders.id, reference: orders.reference, orderName: orders.name };
const lines = () => db.select(lineFields).from(courierStatementRows).innerJoin(courierStatements, eq(courierStatements.id, courierStatementRows.statementId)).leftJoin(orders, eq(orders.id, courierStatementRows.orderId));
export type StatementLine = Awaited<ReturnType<typeof openRows>>[number];

/** Lines still waiting for a decision, across all of a company's statements. */
export const openRows = (courierId: number) => lines().where(and(eq(courierStatements.courierId, courierId), isNull(courierStatementRows.resolvedAt))).orderBy(asc(courierStatements.statementAt), asc(courierStatementRows.serial));

export async function statementOf(settlementId: number) {
  const [statement] = await db.select().from(courierStatements).where(eq(courierStatements.settlementId, settlementId));
  if (!statement) return null;
  return { statementNo: statement.statementNo, statementAt: statement.statementAt.toISOString(), gross: statement.grossIqd, fees: statement.feesIqd, net: statement.netIqd, oldNet: statement.oldNetIqd, rows: await lines().where(eq(courierStatementRows.statementId, statement.id)).orderBy(asc(courierStatementRows.serial)) };
}

/**
 * Every line, in every statement, that fits the search, plus delivery orders that fit it but are on no statement yet.
 * ponytail: filtered in memory (a few hundred lines a month); move the filter to SQL past ~20k lines.
 */
export async function searchStatements(query: string) {
  const fits = lineSearch(query);
  const [all, unlisted] = await Promise.all([
    lines().orderBy(desc(courierStatements.statementAt), asc(courierStatementRows.serial)),
    db.select({ id: orders.id, reference: orders.reference, name: orders.name, phone: orders.phone, total: orders.totalCents, status: orders.status, createdAt: orders.createdAt, settlementId: orders.settlementId, waybill: orders.trackingNumber }).from(orders)
      .where(and(ne(orders.source, 'wholesale'), eq(orders.fulfillment, 'courier'), sql`not exists (select 1 from ${courierStatementRows} r where r.order_id = ${orders.id})`)).orderBy(desc(orders.createdAt)),
  ]);
  const rows = all.filter(fits), missing = unlisted.filter(o => fits({ reference: o.reference, orderName: o.name, orderPhone: o.phone, orderTotal: o.total, waybill: o.waybill }));
  return { total: rows.length, rows: rows.slice(0, 200), orders: missing.slice(0, 20).map(({ createdAt, ...o }) => ({ ...o, day: baghdadDay(createdAt) })) };
}
export type StatementSearchResult = Awaited<ReturnType<typeof searchStatements>>;

/** One line with everything needed to understand it: the store's order beside it, the decision and what it moved. */
export async function lineDetail(rowId: number) {
  const [line] = await lines().where(eq(courierStatementRows.id, rowId));
  if (!line) return null;
  const [extra] = await db.select({ resolvedAt: courierStatementRows.resolvedAt, editedAt: courierStatementRows.editedAt, movement: moneyMovements.amountIqd, from: moneyMovements.fromAccount, statementAt: courierStatements.statementAt, courierId: courierStatements.courierId, courierName: couriers.name })
    .from(courierStatementRows).innerJoin(courierStatements, eq(courierStatements.id, courierStatementRows.statementId)).innerJoin(couriers, eq(couriers.id, courierStatements.courierId)).leftJoin(moneyMovements, eq(moneyMovements.id, courierStatementRows.movementId)).where(eq(courierStatementRows.id, rowId));
  const [order] = line.orderId ? await db.select().from(orders).where(eq(orders.id, line.orderId)) : [];
  // The same customer's other delivery orders, to spot a waybill tied to the wrong one.
  const phone = normalizeIraqPhone(order?.phone ?? line.phone).slice(-10), own = line.phone.slice(-10);
  const near = await db.select({ id: orders.id, reference: orders.reference, total: orders.totalCents, status: orders.status, paymentMethod: orders.paymentMethod, createdAt: orders.createdAt, linked: sql<string | null>`(select r.waybill from ${courierStatementRows} r where r.order_id = ${orders.id} limit 1)` }).from(orders)
    .where(and(ne(orders.source, 'wholesale'), eq(orders.fulfillment, 'courier'), line.orderId ? ne(orders.id, line.orderId) : undefined, sql`right(regexp_replace(${orders.phone}, '\\D', '', 'g'), 10) in (${phone}, ${own})`)).orderBy(desc(orders.createdAt)).limit(6);
  return {
    ...line, courierName: extra.courierName, statementAt: extra.statementAt.toISOString(), resolvedAt: extra.resolvedAt?.toISOString() ?? null, editedAt: extra.editedAt?.toISOString() ?? null,
    movement: extra.movement ? { amount: extra.movement, relief: !!extra.from } : null,
    order: order ? { id: order.id, reference: order.reference, name: order.name, phone: order.phone, governorate: order.governorate, total: order.totalCents, expected: expectedAmount(order), fee: order.courierFeeIqd, status: order.status, paymentMethod: order.paymentMethod, paymentStatus: order.paymentStatus, waybill: order.trackingNumber, day: baghdadDay(order.createdAt), settlementId: order.settlementId } : null,
    near: near.map(({ createdAt, ...o }) => ({ ...o, expected: expectedAmount({ paymentMethod: o.paymentMethod, totalCents: o.total }), day: baghdadDay(createdAt) })),
  };
}
export type LineDetail = NonNullable<Awaited<ReturnType<typeof lineDetail>>>;
