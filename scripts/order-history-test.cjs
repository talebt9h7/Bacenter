// Isolated PostgreSQL tests; never reads DATABASE_URL or contacts a running database.
// Who changed an order and what changed. Run: npm run test:history
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ts = require('typescript'), { PGlite } = require('@electric-sql/pglite');
const { drizzle } = require('drizzle-orm/pglite'), { getTableConfig, PgDialect } = require('drizzle-orm/pg-core'), { eq } = require('drizzle-orm');
const root = path.resolve(__dirname, '..'), cache = new Map(); let database; let session = null, inRequest = true;
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const m = new Module(file, module); cache.set(file, m); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
  m.require = spec => {
    if (spec === '@/db') return { db: database };
    if (spec === '@/lib/settings') return { getSettings: async () => ({ logoUrl: '/images/UR-logo.svg', supportPhone: '07700000000', address: 'Iraq' }), freeShippingFrom: () => 0 };
    if (spec === '@/lib/admin-auth') return { ADMIN_COOKIE: 'a', verifySessionToken: token => token ? JSON.parse(token) : null };
    if (spec === 'next/headers') return { cookies: async () => { if (!inRequest) throw new Error('outside a request'); return { get: () => session && { value: JSON.stringify(session) } }; } };
    if (spec === 'next/cache') return { revalidateTag() {} };
    if (spec.startsWith('@/') || spec.startsWith('.')) { let p = spec.startsWith('@/') ? path.join(root, 'src', spec.slice(2)) : path.resolve(path.dirname(file), spec); if (!path.extname(p)) p += '.ts'; return load(p); }
    return require(spec);
  };
  m._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file); return m.exports;
}
const schema = load(path.join(root, 'src/db/schema.ts')), dialect = new PgDialect();
const quote = s => `"${s.replaceAll('"', '""')}"`;
async function createTable(client, table) {
  const { name, columns } = getTableConfig(table);
  const defs = columns.map(c => {
    let d = `${quote(c.name)} ${c.getSQLType()}` + (c.primary ? ' PRIMARY KEY' : '') + (c.isUnique && !c.primary ? ' UNIQUE' : '') + (c.notNull ? ' NOT NULL' : '');
    if (c.default !== undefined) { const v = c.default; d += ' DEFAULT ' + (v && typeof v.getSQL === 'function' ? dialect.sqlToQuery(v).sql : typeof v === 'string' ? `'${v.replaceAll("'", "''")}'` : typeof v === 'object' ? `'${JSON.stringify(v)}'::jsonb` : String(v)); }
    return d;
  }); await client.exec(`CREATE TABLE ${quote(name)} (${defs.join(', ')})`);
}
(async () => {
  const client = new PGlite(); database = drizzle(client);
  const { orders, orderEvents, activityLog, customers, coupons, shippingZones, couriers, settings, courierSettlements, adminUsers, products, productVariants, inventoryBatches, inventoryMovements } = schema;
  for (const t of [orders, orderEvents, activityLog, customers, coupons, shippingZones, couriers, settings, courierSettlements, adminUsers, products, productVariants, inventoryBatches, inventoryMovements]) await createTable(client, t);
  // The migration adds exactly what the schema expects, on a table that already has old events.
  await client.exec(`ALTER TABLE order_events DROP COLUMN actor_type, DROP COLUMN actor_name, DROP COLUMN changes; INSERT INTO order_events (order_id, type, message) VALUES (999, 'edited', 'Order details updated')`);
  await client.exec(fs.readFileSync(path.join(root, 'drizzle/0045_order_event_history.sql'), 'utf8'));
  const { transitionOrder, updateOrderDetails, orderWithEvents, appendItemsToOrder } = load(path.join(root, 'src/lib/orders.ts'));
  const { createSettlement, deleteSettlement } = load(path.join(root, 'src/lib/accounts.ts'));
  const { diffOrder } = load(path.join(root, 'src/lib/order-changes.ts'));
  let n = 0; const test = async (name, fn) => { await fn(); console.log(`PASS ${++n}: ${name}`); };
  await database.insert(adminUsers).values({ username: 'sara', name: 'Sara', passwordHash: 'x', role: 'sales' });
  await database.insert(shippingZones).values([{ code: 'baghdad', nameEn: 'Baghdad', nameAr: 'بغداد', rate: 5000 }, { code: 'erbil', nameEn: 'Erbil', nameAr: 'أربيل', rate: 5000 }]);
  const [courier] = await database.insert(couriers).values({ name: 'Fast', defaultFeeIqd: 5000, returnFeeIqd: 0 }).returning();
  const items = [{ productId: 'oma', variantId: 1, name: 'Oma', color: 'Brown', quantity: 1, unitPrice: 40000 }];
  const [order] = await database.insert(orders).values({ reference: 'T1', sessionId: 's', name: 'Ali', email: '', phone: '07700000001', governorate: 'baghdad', address: { city: 'Karrada', line1: 'Street 1', governorateAr: 'بغداد' }, items, status: 'delivered', deliveredAt: new Date(), paymentMethod: 'cod', paymentStatus: 'unpaid', subtotalCents: 40000, shippingCents: 5000, totalCents: 45000, courierId: courier.id, courierFeeIqd: 5000 }).returning();
  const same = { name: 'Ali', phone: '07700000001', governorate: 'baghdad', city: 'Karrada', address: 'Street 1', shippingCents: 5000, discountCents: 0, paymentMethod: 'cod', paymentStatus: 'unpaid' };
  const last = async () => (await orderWithEvents(order.id)).events.at(-1), count = async () => (await orderWithEvents(order.id)).events.length;
  const field = (e, f) => { const c = e.changes.find(x => x.field === f); return c && [c.from, c.to]; };
  await test('a team member edit records the name and every changed field, and only those', async () => {
    session = { type: 'user', id: 1 };
    await updateOrderDetails(order.id, { ...same, name: 'Ali Hassan', phone: '07700000002', governorate: 'erbil', city: 'Ankawa', discountCents: 5000 });
    const e = await last(); assert.deepEqual([e.type, e.actorType, e.actorName], ['edited', 'user', 'Sara']);
    assert.deepEqual(e.changes.map(c => [c.field, c.from, c.to]), [['discount', 0, 5000], ['total', 45000, 40000], ['name', 'Ali', 'Ali Hassan'], ['phone', '07700000001', '07700000002'], ['governorate', 'بغداد', 'أربيل'], ['city', 'Karrada', 'Ankawa']]);
  });
  const now = { ...same, name: 'Ali Hassan', phone: '07700000002', governorate: 'erbil', city: 'Ankawa', discountCents: 5000 };
  await test('saving without a change adds nothing', async () => { const before = await count(); await updateOrderDetails(order.id, now); assert.equal(await count(), before); });
  await test('an internal note is an edit by the owner, not a new delivery', async () => {
    session = { type: 'owner' }; await transitionOrder(order.id, 'delivered', { adminNote: 'call first' });
    const e = await last(); assert.deepEqual([e.type, e.actorType, field(e, 'adminNote')], ['edited', 'owner', [null, 'call first']]); assert.equal(e.changes.length, 1);
  });
  await test('the delivery company is recorded by name', async () => { await updateOrderDetails(order.id, { ...now, courierId: null }); const e = await last(); assert.deepEqual(field(e, 'courier'), ['Fast', null]); assert.deepEqual(field(e, 'courierFee'), [5000, null]); await updateOrderDetails(order.id, { ...now, courierId: courier.id, courierFeeIqd: 5000 }); });
  await test('a settlement and its removal are recorded', async () => {
    const s = await createSettlement({ courierId: courier.id, orderIds: [order.id], receivedIqd: 35000, account: 'cash', settledAt: new Date() });
    let e = await last(); assert.deepEqual([field(e, 'paymentStatus'), field(e, 'settlement')], [['unpaid', 'paid'], [null, s.id]]);
    await deleteSettlement(s.id); e = await last(); assert.deepEqual([field(e, 'paymentStatus'), field(e, 'settlement')], [['paid', 'unpaid'], [s.id, null]]);
  });
  await test('a status change records before and after', async () => { await transitionOrder(order.id, 'returned'); const e = await last(); assert.equal(e.type, 'returned'); assert.deepEqual(field(e, 'status'), ['delivered', 'returned']); });
  await test('items a shopper adds are credited to the shopper, even with an admin signed in', async () => {
    const [o] = await database.insert(orders).values({ reference: 'T2', sessionId: 's2', name: 'Noor', email: '', address: {}, items, status: 'pending', subtotalCents: 40000, shippingCents: 0, totalCents: 40000 }).returning();
    await database.transaction(tx => appendItemsToOrder(tx, o.id, [{ productId: 'ur', variantId: 2, name: 'Ur', color: 'Black', quantity: 2, unitPrice: 10000 }]));
    const e = (await orderWithEvents(o.id)).events.at(-1); assert.equal(e.actorType, 'customer'); assert.equal(e.changes.find(c => c.field === 'itemAdded').item, 'Ur (Black)'); assert.deepEqual(field(e, 'total'), [40000, 60000]);
  });
  await test('outside a request the change is credited to the system', async () => { inRequest = false; await transitionOrder(order.id, 'returned', { adminNote: 'x' }); assert.equal((await last()).actorType, 'system'); inRequest = true; });
  await test('products: quantity, price, removed and added are told apart', () => {
    const line = (variantId, quantity, unitPrice) => ({ variantId, name: `P${variantId}`, color: 'Red', quantity, unitPrice });
    const got = diffOrder({ ...order, items: [line(1, 1, 100), line(2, 1, 200), line(4, 1, 5)] }, { ...order, items: [line(1, 3, 90), line(3, 1, 300), line(4, 1, 5)] });
    assert.deepEqual(got.map(c => [c.field, c.item, c.from, c.to]), [['itemQuantity', 'P1 (Red)', 1, 3], ['itemPrice', 'P1 (Red)', 100, 90], ['itemRemoved', 'P2 (Red)', 1, null], ['itemAdded', 'P3 (Red)', null, 1], ['itemPrice', 'P3 (Red)', null, 300]]);
  });
  await test('old events stay readable', async () => { const [e] = await database.select().from(orderEvents).where(eq(orderEvents.orderId, 999)); assert.deepEqual([e.actorType, e.changes], [null, null]); });
  await client.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
