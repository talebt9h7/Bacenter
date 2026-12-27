// Matching rules for delivery-company statements, on made-up data. Run: npm run test:courier
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), Module = require('node:module'), ts = require('typescript');
const root = path.resolve(__dirname, '..');
function load(file) {
  const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
  m.require = spec => spec.startsWith('.') || spec.startsWith('@/') ? load((spec.startsWith('@/') ? path.join(root, 'src', spec.slice(2)) : path.resolve(path.dirname(file), spec)) + '.ts') : require(spec);
  m._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file); return m.exports;
}
const { matchStatement, readStatement } = load(path.join(root, 'src/lib/courier-statement.ts'));
const row = (serial, phone, amount, date = '2026-11-20', extra = {}) => ({ serial, waybill: String(900000000000000 + serial), phone, governorate: '', date, amount, oldAmount: null, fee: 5000, note: '', ...extra });
const order = (id, phone, totalCents, extra = {}) => ({ id, reference: `UR-${id}`, name: 'x', phone, status: 'delivered', paymentMethod: 'cod', totalCents, trackingNumber: null, createdAt: new Date('2026-11-20T09:00:00Z'), ...extra });
const run = (rows, orders, opts = {}) => matchStatement(rows, orders, { firstOrderDay: '2026-11-14', ...opts }).map(r => [r.kind, r.order?.id ?? null]);
const A = '07700000001', B = '07700000002';
let n = 0; const test = (name, fn) => { fn(); console.log(`PASS ${++n}: ${name}`); };
test('same phone and amount match, +964 phones included', () => assert.deepEqual(run([row(1, A, 40000)], [order(1, '+9647700000001', 40000)]), [['match', 1]]));
test('a different amount needs review', () => assert.deepEqual(run([row(1, A, 39000)], [order(1, A, 40000)]), [['diff', 1]]));
test('a prepaid order is expected at zero', () => assert.deepEqual(run([row(1, A, 0)], [order(1, A, 40000, { paymentMethod: 'bank_transfer' })]), [['match', 1]]));
test('a cash order collected at zero needs review', () => assert.deepEqual(run([row(1, A, 0, undefined, { oldAmount: 92000 })], [order(1, A, 92000)]), [['diff', 1]]));
test('two orders of one customer go to the right waybills', () => assert.deepEqual(run([row(1, A, 38000), row(2, A, 43000)], [order(1, A, 43000), order(2, A, 38000)]), [['match', 2], ['match', 1]]));
test('one order never closes two waybills', () => assert.deepEqual(run([row(1, A, 40000), row(2, A, 0)], [order(1, A, 40000)]), [['match', 1], ['none', null]]));
test('returned orders are never closed silently', () => assert.deepEqual(run([row(1, A, 40000)], [order(1, A, 40000, { status: 'returned' })]), [['diff', 1]]));
test('unmatched waybills before the first order are old-system ones', () => assert.deepEqual(run([row(1, B, 40000, '2026-11-01'), row(2, B, 40000)], []), [['old', null], ['none', null]]));
test('a waybill from an earlier statement is a duplicate', () => assert.deepEqual(run([row(1, A, 40000)], [order(1, A, 40000)], { knownWaybills: new Set(['900000000000001']) }), [['dup', null]]));
const page = net => [[['10008070000000001', 11, 603, 142], ['17:08:19 01-12-2026 :التاريخ', 433, 607, 151], ['عدد الوصولات: 1', 248, 578, 99], [`المبلغ الكلي: ${net} دينار`, 12, 578, 148], ['1', 571, 477, 5], ['900000000000001', 382, 477, 75], [A, 320, 477, 55], ['43000', 279, 477, 25], ['5000', 179, 477, 20], ['2026-11-20', 13, 477, 47]].map(([s, x, y, w]) => ({ s, x, y, w }))];
test('a statement is read when its total agrees', () => { const p = readStatement(page('38,000')); assert.equal(p.net, 38000); assert.equal(p.statementAt, '2026-12-01T14:08:19.000Z'); assert.equal(p.rows[0].amount, 43000); });
test('a statement whose total disagrees is refused', () => assert.throws(() => readStatement(page('39,000'))));
const { lineSearch } = load(path.join(root, 'src/lib/statement-search.ts'));
const line = { settlementId: 2, statementNo: '10008070000000001', waybill: '900826112504683', phone: '07701234567', orderPhone: '+9647709999999', reference: 'UR-F8CD6A', orderName: 'أحمد عبدالله', governorate: 'كركوك', note: '', reason: 'بالنظام 92,000', amount: 127000, oldAmount: null, orderTotal: 132000, original: { amount: 125000 } };
const finds = q => lineSearch(q)(line);
test('search finds a line by waybill, phone in any form, order, customer or amount', () => { for (const q of ['900826112504683', '4683', '٤٦٨٣', '07701234567', '0770 123 4567', '+964 770 123 4567', '9647701234567', '4567', '07709999999', 'ur-f8cd6a', 'f8cd', 'احمد عبدالله', 'كركوك احمد', '127,000', '127000', '132', '125000', '10008070000000001', 'كشف 2']) assert.ok(finds(q), q); });
test('search leaves out lines that only partly fit', () => { for (const q of ['07701234568', '900826112504684', 'محمد', 'احمد بغداد', '5000', '128000', '3', '0112']) assert.ok(!finds(q), q); });
