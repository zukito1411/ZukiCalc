import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createId,
  parseMoney,
  formatMoney,
  createSection,
  createItem,
  getSectionTotals,
  getBudgetTotals,
  createEmptyBudget,
  createDemoBudget,
  validateBudget,
  serialiseBudget,
  parseBudgetBackup,
} from '../src/budget.js';

function fixture() {
  return {
    version: 1,
    currency: 'PHP',
    title: 'Example plan',
    sections: [{
      id: 'section-one',
      name: 'Supplies',
      amount: 91_234,
      items: [{ id: 'item-one', name: 'Paper', amount: 8_125 }],
    }],
  };
}

test('decimal inputs become exact integer cents, including fractional cent traps', () => {
  for (const [input, cents] of [
    ['0', 0], ['0.29', 29], ['1.01', 101], ['1234.56', 123_456],
    ['1,234.56', 123_456], ['12,345,678.90', 1_234_567_890],
    [' .75 ', 75], ['42.', 4_200], ['00042.60', 4_260], [0.29, 29],
    ['9,999,999,999.99', 999_999_999_999],
  ]) {
    assert.deepEqual(parseMoney(input), { valid: true, cents, error: null }, String(input));
  }
});

test('malformed, negative and over-precision inputs are rejected without coercion', () => {
  const invalid = [
    '', ' ', '.', '1.234', '1,23', '1234,567', ',123', '1,234,', '0,001',
    '1 234', '1e3', '-0', '-1.25', '+42', '₱42', 'NaN', 'Infinity',
    '9,999,999,999.999', '10,000,000,000', Infinity, -Infinity, NaN,
    null, undefined, true, {}, [], 42n,
  ];
  for (const input of invalid) {
    const result = parseMoney(input);
    assert.equal(result.valid, false, String(input));
    assert.equal(result.cents, null);
    assert.equal(typeof result.error, 'string');
    assert.ok(result.error.length > 0);
  }
});

test('section leftovers stay independent while summary combines their results', () => {
  const sections = [
    { amount: 91_234, items: [{ amount: 8_125 }, { amount: 23_456 }] },
    { amount: 64_321, items: [{ amount: 70_000 }] },
  ];
  assert.deepEqual(getSectionTotals(sections[0]), { allocated: 31_581, leftover: 59_653 });
  assert.deepEqual(getSectionTotals(sections[1]), { allocated: 70_000, leftover: -5_679 });
  assert.deepEqual(getBudgetTotals(sections), {
    available: 155_555,
    allocated: 101_581,
    leftover: 53_974,
    sectionCount: 2,
    itemCount: 3,
  });
  sections[0].amount += 61;
  assert.equal(getSectionTotals(sections[1]).leftover, -5_679);
  assert.equal(getBudgetTotals(sections).leftover, 54_035);
});

test('empty and fully allocated sections calculate without a special case', () => {
  assert.deepEqual(getSectionTotals({ amount: 876, items: [] }), { allocated: 0, leftover: 876 });
  assert.deepEqual(getSectionTotals({ amount: 57, items: [{ amount: 28 }, { amount: 29 }] }), {
    allocated: 57, leftover: 0,
  });
  assert.deepEqual(getBudgetTotals([]), {
    available: 0, allocated: 0, leftover: 0, sectionCount: 0, itemCount: 0,
  });
});

test('currency formatting retains exact cents for small negatives and huge totals', () => {
  assert.equal(formatMoney(123_456), '₱1,234.56');
  assert.equal(formatMoney(-1), '-₱0.01');
  assert.equal(formatMoney(0), '₱0.00');
  assert.equal(formatMoney(Number.MAX_SAFE_INTEGER), '₱90,071,992,547,409.91');
  assert.equal(formatMoney(-Number.MAX_SAFE_INTEGER), '-₱90,071,992,547,409.91');
  assert.match(formatMoney(123_456, 'JPY'), /1,234\.56$/);
  for (const currency of ['USD', 'EUR', 'GBP', 'SGD', 'AED']) {
    assert.match(formatMoney(321, currency), /3\.21/);
  }
  assert.throws(() => formatMoney(0.5), /whole number of cents/);
  assert.throws(() => formatMoney(Infinity), /whole number of cents/);
  assert.throws(() => formatMoney(42, 'INVALID'), /supported currency/);
});

test('factories produce independent records and unique identifiers', () => {
  const ids = new Set(Array.from({ length: 40 }, () => createId()));
  assert.equal(ids.size, 40);
  const section = createSection('  Weekend  ', 62_345);
  const item = createItem('  Tickets  ', 1_234);
  assert.equal(section.name, 'Weekend');
  assert.equal(item.name, 'Tickets');
  section.items.push(item);
  assert.deepEqual(createSection().items, []);
  assert.notEqual(section.id, item.id);
  assert.deepEqual(createEmptyBudget(), { version: 1, currency: 'PHP', title: 'My budget', sections: [] });
  assert.throws(() => createItem('Fractional cents', 1.5), /whole number of cents/);
  assert.throws(() => createSection('Negative', -1), /whole number of cents/);
});

test('demo data is valid and produces fresh records on every load', () => {
  const first = createDemoBudget();
  const second = createDemoBudget();
  assert.deepEqual(validateBudget(first), first);
  assert.ok(first.sections.length > 0);
  assert.notEqual(first.sections[0].id, second.sections[0].id);
  first.sections[0].items.length = 0;
  assert.ok(second.sections[0].items.length > 0);
});

test('validation sanitizes extras without mutating source and preserves names as text', () => {
  const source = fixture();
  source.currency = ' php ';
  source.title = ' Example plan ';
  source.extra = 'discard me';
  source.sections[0].extra = 'discard me too';
  source.sections[0].items[0].name = '<img src=x onerror=alert(1)>';
  const clean = validateBudget(source);
  assert.deepEqual(Object.keys(clean), ['version', 'currency', 'title', 'sections']);
  assert.deepEqual(Object.keys(clean.sections[0]), ['id', 'name', 'amount', 'items']);
  assert.equal(clean.currency, 'PHP');
  assert.equal(clean.title, 'Example plan');
  assert.equal(source.title, ' Example plan ');
  assert.equal(clean.sections[0].items[0].name, '<img src=x onerror=alert(1)>');
  clean.sections[0].items[0].amount = 1;
  assert.equal(source.sections[0].items[0].amount, 8_125);
});

test('missing, unsafe and duplicate identifiers are repaired globally', () => {
  const raw = fixture();
  raw.sections[0].id = 'duplicate';
  raw.sections[0].items[0].id = 'duplicate';
  raw.sections.push({
    name: 'Other', amount: 654,
    items: [
      { id: 'duplicate', name: 'A', amount: 3 },
      { id: '<bad id>', name: 'B', amount: 4 },
    ],
  });
  const clean = validateBudget(raw);
  const ids = clean.sections.flatMap((section) => [section.id, ...section.items.map((item) => item.id)]);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(clean.sections[0].id, 'duplicate');
  assert.ok(ids.every((id) => typeof id === 'string' && id.length > 0 && !id.includes('<')));
});

test('validation rejects malformed shapes, unsupported versions, currencies and names', () => {
  for (const raw of [null, [], 'text', 42]) assert.throws(() => validateBudget(raw), /JSON object/);
  for (const [mutate, expected] of [
    [(b) => { b.version = 2; }, /version/],
    [(b) => { b.currency = 'BTC'; }, /supported currency/],
    [(b) => { b.title = 'x'.repeat(121); }, /120 characters/],
    [(b) => { b.title = null; }, /must be text/],
    [(b) => { b.sections = {}; }, /sections list/],
    [(b) => { b.sections[0] = null; }, /Section 1 must be an object/],
    [(b) => { b.sections[0].name = 'x'.repeat(121); }, /120 characters/],
    [(b) => { b.sections[0].items = null; }, /items list/],
    [(b) => { b.sections[0].items[0] = []; }, /item 1 must be an object/],
    [(b) => { b.sections[0].items[0].name = 4; }, /must be text/],
  ]) {
    const budget = fixture();
    mutate(budget);
    assert.throws(() => validateBudget(budget), expected);
  }
});

test('unsafe, negative, fractional or coerced money never enters the stored schema', () => {
  for (const invalid of [1.2, -1, '123', null, NaN, Infinity, 1_000_000_000_000, Number.MAX_SAFE_INTEGER + 1]) {
    const sectionBudget = fixture();
    sectionBudget.sections[0].amount = invalid;
    assert.throws(() => validateBudget(sectionBudget), /whole number of cents/);
    const itemBudget = fixture();
    itemBudget.sections[0].items[0].amount = invalid;
    assert.throws(() => validateBudget(itemBudget), /whole number of cents/);
  }
});

test('section and item count bounds are enforced', () => {
  const raw = fixture();
  raw.sections = Array.from({ length: 101 }, () => createSection());
  assert.throws(() => validateBudget(raw), /100 sections/);
  raw.sections = [createSection()];
  raw.sections[0].items = Array.from({ length: 201 }, () => createItem());
  assert.throws(() => validateBudget(raw), /200 items/);
  raw.sections[0].items.pop();
  assert.equal(validateBudget(raw).sections[0].items.length, 200);
});

test('aggregate overflow is rejected even if every individual input is permitted', () => {
  const raw = createEmptyBudget();
  raw.sections = Array.from({ length: 46 }, () => ({
    id: createId(), name: 'Large example', amount: 0,
    items: Array.from({ length: 200 }, () => createItem('Example', 999_999_999_999)),
  }));
  assert.throws(() => getBudgetTotals(raw.sections), /too large to calculate exactly/);
  assert.throws(() => validateBudget(raw), /too large to calculate exactly/);
});

test('JSON backups round-trip with metadata and only supported data fields', () => {
  const budget = fixture();
  const text = serialiseBudget(budget);
  const exported = JSON.parse(text);
  assert.equal(exported.app, 'ZukiCalc');
  assert.ok(Number.isFinite(Date.parse(exported.exportedAt)));
  assert.deepEqual(parseBudgetBackup(text), budget);
  assert.deepEqual(parseBudgetBackup(`\uFEFF${text}`), budget);
  assert.deepEqual(parseBudgetBackup(JSON.stringify(budget)), budget);
  assert.equal(text.endsWith('\n'), true);
});

test('bad JSON, unrelated backups, oversized files and invalid imported amounts fail clearly', () => {
  assert.throws(() => parseBudgetBackup(''), /backup is empty/);
  assert.throws(() => parseBudgetBackup('{'), /not valid JSON/);
  assert.throws(() => parseBudgetBackup('x'.repeat(10_000_001)), /too large/);
  assert.throws(() => parseBudgetBackup(JSON.stringify({ ...fixture(), app: 'OtherApp' })), /not a ZukiCalc backup/);
  const invalid = fixture();
  invalid.sections[0].amount = 1.25;
  assert.throws(() => parseBudgetBackup(JSON.stringify(invalid)), /whole number of cents/);
  assert.throws(() => serialiseBudget(invalid), /whole number of cents/);
});
