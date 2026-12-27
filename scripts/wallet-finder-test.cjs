/* Checks the wallet finder's matching rules on a small made-up catalogue: npm run test:wallet */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ts = require('typescript');
const file = path.join(__dirname, '../src/lib/wallet-finder.ts');
const m = new Module(file); m._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
const { walletsOf, findWallets, CARD_OPTIONS, CASH_OPTIONS } = m.exports;
const wallet = (id, cards, cash, colors, extra = []) => ({ id, details: { headline: '', headlineAr: '', features: [], featuresAr: extra, highlights: [...(cards ? [{ icon: 'cards', text: '', textAr: cards }] : []), ...(cash ? [{ icon: 'cash', text: '', textAr: cash }] : [])] }, colors: colors.map(([nameAr, stock, sizeAr = ''], i) => ({ id: i + 1, name: nameAr, nameAr, sizeAr, size: sizeAr, stock, images: ['x'] })) });
const list = walletsOf([
  wallet('small', '6-5', '', [['اخضر', 5]], ['ماك سيف لصق بظهر الهاتف']),
  wallet('mid', '9-8 بطاقة', '35-25 ورقة نقدية', [['بني', 5], ['اسود', 0]], ['يحتوي على مشبك معدني']),
  wallet('sized', '٩ بطاقات', '60-40', [['اسود', 5, 'بدون حديد'], ['بني', 0, 'مع حديد'], ['أسود', 5, 'مع حديد']]),
  wallet('big', 'اكثر من 16 بطاقة', '200-150 ورقة نقدية', [['بني', 5], ['بني مزخرف', 5]]),
  wallet('unknown', '', '', [['بني', 5]]),
]);
const ids = a => findWallets(list, { cards: null, cash: null, ...a }).map(x => x.product.id);
assert.equal(list.length, 4, 'a wallet with no stated capacity is left out');
assert.deepEqual(ids({ cards: 9 }), [], 'no result before both questions are answered');
assert.deepEqual(ids({ cards: 6, cash: 0 })[0], 'small');
assert.deepEqual(ids({ cards: 9, cash: 35 }), ['mid', 'sized', 'big'], 'closest size first');
assert.deepEqual(ids({ cards: 12, cash: 0 }), ['big']);
assert.deepEqual(ids({ cards: 9, cash: 60, extra: 'clip' }), ['sized']);
assert.equal(findWallets(list, { cards: 9, cash: 60, extra: 'clip' })[0].variant.sizeAr, 'مع حديد', 'the version with the clip is the one shown');
assert.equal(findWallets(list, { cards: 9, cash: 35, finish: 'textured' })[0].variant.nameAr, 'بني مزخرف');
const near = findWallets(list, { cards: 12, cash: 150, color: 'green' });
assert.deepEqual([near[0].product.id, near[0].missing], ['big', ['color']], 'capacity is kept, the missing colour is reported');
for (const cards of CARD_OPTIONS) for (const cash of CASH_OPTIONS) for (const r of findWallets(list, { cards, cash })) assert.ok(r.cards >= cards && (!cash || r.cash >= cash) && r.variant.stock > 0);
console.log('wallet finder: all checks passed');
