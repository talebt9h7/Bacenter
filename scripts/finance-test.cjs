// Checks the money formulas behind the reports with worked examples. No database, invented figures.
// Run: npm run test:finance
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), Module = require('node:module'), ts = require('typescript');
const lib = path.resolve(__dirname, '../src/lib'), cache = {};
function load(name) {
  if (cache[name]) return cache[name].exports;
  const file = path.join(lib, `${name}.ts`), m = cache[name] = new Module(file, module);
  m.require = spec => spec.startsWith('./') ? load(spec.slice(2)) : require(spec);
  m._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
  return m.exports;
}
const { orderMoney, summarize } = load('finance'), { collectionSummary, storeDue } = load('collection');
let id = 0;
const order = (o = {}) => {
  const items = o.items ?? [{ productId: 'a', quantity: 2, unitPrice: 50_000, purchaseCostCents: 20_000 }];
  const gross = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0), base = { id: ++id, source: 'website', paymentMethod: 'cod', paymentStatus: 'unpaid', fulfillment: 'courier', courierFeeIqd: 5_000, shippingCents: 5_000, discountCents: 0, gatewayFeeIqd: 0, paidCents: 0, ...o, items };
  return { ...base, totalCents: gross - base.discountCents + base.shippingCents };
};

// Ordinary order: 100,000 of goods, 40,000 cost; the 5,000 delivery goes to the courier.
let m = orderMoney(order());
assert.deepEqual([m.revenue, m.cogs, m.deliveryCost, m.profit], [100_000, 40_000, 0, 60_000]);
// Free delivery: the store pays the courier.
m = orderMoney(order({ shippingCents: 0 })); assert.deepEqual([m.deliveryCost, m.freeDeliveryOrders, m.profit], [5_000, 1, 55_000]);
// Discount comes off revenue once; the gateway's commission comes off profit.
m = orderMoney(order({ discountCents: 10_000, paymentMethod: 'electronic', gatewayFeeIqd: 950 })); assert.deepEqual([m.revenue, m.gatewayFees, m.profit], [90_000, 950, 49_050]);
// Unknown cost: its revenue is reported, never counted as profit.
m = orderMoney(order({ items: [{ productId: 'a', quantity: 1, unitPrice: 30_000, purchaseCostCents: null }, { productId: 'b', quantity: 1, unitPrice: 50_000, purchaseCostCents: 20_000 }] })); assert.deepEqual([m.revenue, m.unknownCostRevenue, m.profit], [80_000, 30_000, 30_000]);
// Pickup: no courier, no fee.
assert.equal(orderMoney(order({ fulfillment: 'pickup', shippingCents: 0, courierFeeIqd: null })).profit, 60_000);

const open = order({ shippingCents: 0 }), wholesale = order({ source: 'wholesale', paymentMethod: 'credit', shippingCents: 0, courierFeeIqd: null, paidCents: 30_000, paymentStatus: 'partial' });
const list = [
  order({ paymentStatus: 'paid' }), order(), order({ shippingCents: 0 }), open, wholesale,
  order({ source: 'wholesale', paymentMethod: 'credit', shippingCents: 0, courierFeeIqd: null, paidCents: 118_000, paymentStatus: 'paid' }),
  order({ paymentMethod: 'electronic', paymentStatus: 'paid', gatewayFeeIqd: 1_050 }), order({ paymentMethod: 'bank_transfer' }),
  order({ paymentMethod: 'cash', paymentStatus: 'paid', fulfillment: 'pickup', shippingCents: 0, courierFeeIqd: null, discountCents: 7_500 }),
];
const s = summarize(list), c = collectionSummary(list, new Set([open.id]));
assert.deepEqual(Object.fromEntries(Object.entries(c.places).map(([k, v]) => [k, v.amount])), { received: 100_000 + 30_000 + 100_000 + 98_950 + 92_500, courier: 100_000 + 95_000, review: 95_000, credit: 70_000, transfer: 100_000 });
assert.equal(c.overpaid, 18_000);
// Every dinar is somewhere, and the money side agrees with the profit statement.
assert.equal(Object.values(c.places).reduce((t, p) => t + p.amount, 0), c.due);
assert.equal(c.methods.reduce((t, x) => t + x.due, 0), c.due);
assert.equal(c.due, s.revenue - s.deliveryCost - s.gatewayFees);
assert.equal(s.revenue - s.cogs - s.unknownCostRevenue - s.deliveryCost - s.gatewayFees, s.profit);
assert.equal(storeDue(order()), 100_000);
console.log('finance: all checks passed');
