/**
 * ZukiCalc's data and calculation layer.
 *
 * Every stored monetary amount is an integer number of cents. A section owns
 * its own starting amount; no calculation carries another section's balance
 * forward. Only the summary adds section results together.
 */

const VERSION = 1;
const MAX_AMOUNT_CENTS = 999_999_999_999;
const MAX_SECTIONS = 100;
const MAX_ITEMS = 200;
const MAX_TEXT_LENGTH = 120;
const MAX_BACKUP_LENGTH = 10_000_000;
const CURRENCIES = new Set(['PHP', 'USD', 'EUR', 'GBP', 'JPY', 'SGD', 'AED']);
const formatters = new Map();
let fallbackIdSequence = 0;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function checkAmount(value, label = 'Amount') {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_AMOUNT_CENTS) {
    throw new Error(`${label} must be a whole number of cents between 0 and ${MAX_AMOUNT_CENTS}.`);
  }
  return value === 0 ? 0 : value;
}

function checkText(value, label) {
  if (typeof value !== 'string') {
    throw new Error(`${label} must be text.`);
  }
  if (value.length > MAX_TEXT_LENGTH) {
    throw new Error(`${label} must be ${MAX_TEXT_LENGTH} characters or fewer.`);
  }
  return value.trim();
}

function checkCurrency(value) {
  if (typeof value !== 'string' || !CURRENCIES.has(value.trim().toUpperCase())) {
    throw new Error('Choose a supported currency: PHP, USD, EUR, GBP, JPY, SGD or AED.');
  }
  return value.trim().toUpperCase();
}

function safeAdd(left, right) {
  const result = left + right;
  if (!Number.isSafeInteger(result)) {
    throw new Error('The combined total is too large to calculate exactly. Reduce the amounts or use fewer items.');
  }
  return result;
}

/** Generate an identifier without requiring an external library. */
export function createId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  fallbackIdSequence += 1;
  return `zc-${Date.now().toString(36)}-${fallbackIdSequence.toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
}

/**
 * Parse an editable decimal amount without floating-point multiplication.
 * Accepts plain numbers, conventional thousands separators, and up to two
 * decimal places. Leading/trailing whitespace, .50 and 12. are accepted.
 */
export function parseMoney(raw) {
  const invalid = (error) => ({ valid: false, cents: null, error });
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    return invalid('Enter an amount using numbers.');
  }
  if (typeof raw === 'number' && !Number.isFinite(raw)) {
    return invalid('Enter a finite amount.');
  }

  const value = String(raw).trim();
  if (value === '') return invalid('Enter an amount.');
  if (value.startsWith('-')) return invalid('Enter zero or a positive amount.');

  const validPattern = /^(?:(?:\d+|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d{0,2})?|\.\d{1,2})$/;
  if (!validPattern.test(value)) {
    return invalid('Use a number with up to two decimal places, such as 1,234.56.');
  }

  const [whole = '', fraction = ''] = value.replaceAll(',', '').split('.');
  const centsText = `${whole || '0'}${fraction.padEnd(2, '0')}`.replace(/^0+(?=\d)/, '');
  if (centsText.length > 12 || BigInt(centsText) > BigInt(MAX_AMOUNT_CENTS)) {
    return invalid('The maximum amount is 9,999,999,999.99.');
  }

  return { valid: true, cents: Number(centsText), error: null };
}

/** Format exact integer cents, including negative leftovers and large totals. */
export function formatMoney(cents, currency = 'PHP') {
  if (!Number.isSafeInteger(cents)) {
    throw new Error('The amount to display must be an exact whole number of cents.');
  }
  const code = checkCurrency(currency);
  if (!formatters.has(code)) {
    formatters.set(code, new Intl.NumberFormat('en-PH', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }));
  }

  // Formatting the whole portion as a BigInt avoids rounding cents when a
  // valid total is close to Number.MAX_SAFE_INTEGER.
  const absolute = BigInt(Math.abs(cents));
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, '0');
  const signedWhole = cents < 0 ? (whole === 0n ? -0 : -whole) : whole;
  return formatters.get(code).formatToParts(signedWhole)
    .map((part) => part.type === 'fraction' ? fraction : part.value)
    .join('');
}

export function createSection(name = '', amount = 0) {
  return {
    id: createId(),
    name: checkText(name, 'Section name'),
    amount: checkAmount(amount, 'Section amount'),
    items: [],
  };
}

export function createItem(name = '', amount = 0) {
  return {
    id: createId(),
    name: checkText(name, 'Item name'),
    amount: checkAmount(amount, 'Item amount'),
  };
}

export function getSectionTotals(section) {
  if (!isRecord(section)) throw new Error('Each section must be an object.');
  const available = checkAmount(section.amount, 'Section amount');
  if (!Array.isArray(section.items)) throw new Error('Each section must contain an items list.');
  if (section.items.length > MAX_ITEMS) throw new Error(`Each section can contain up to ${MAX_ITEMS} items.`);

  let allocated = 0;
  for (let index = 0; index < section.items.length; index += 1) {
    const item = section.items[index];
    if (!isRecord(item)) throw new Error(`Item ${index + 1} must be an object.`);
    allocated = safeAdd(allocated, checkAmount(item.amount, `Item ${index + 1} amount`));
  }
  return { allocated, leftover: available - allocated };
}

export function getBudgetTotals(sections) {
  if (!Array.isArray(sections)) throw new Error('The budget must contain a sections list.');
  if (sections.length > MAX_SECTIONS) throw new Error(`A budget can contain up to ${MAX_SECTIONS} sections.`);

  let available = 0;
  let allocated = 0;
  let itemCount = 0;
  for (const section of sections) {
    const totals = getSectionTotals(section);
    available = safeAdd(available, section.amount);
    allocated = safeAdd(allocated, totals.allocated);
    itemCount += section.items.length;
  }
  return {
    available,
    allocated,
    leftover: available - allocated,
    sectionCount: sections.length,
    itemCount,
  };
}

export function createEmptyBudget() {
  return { version: VERSION, currency: 'PHP', title: 'My budget', sections: [] };
}

/** Generic public examples. These are not a user's personal budget. */
export function createDemoBudget() {
  const weekend = createSection('Weekend plan', 240_000);
  weekend.items = [
    createItem('Food & coffee', 36_500),
    createItem('Transport', 18_500),
    createItem('Activities', 68_000),
  ];
  const project = createSection('Project fund', 750_000);
  project.items = [
    createItem('Supplies', 187_500),
    createItem('Tools', 96_000),
  ];
  return {
    version: VERSION,
    currency: 'PHP',
    title: 'Sample budget',
    sections: [weekend, project],
  };
}

/**
 * Validate untrusted saved data and copy only supported fields. IDs are unique
 * across both sections and items; missing, unusable or repeated IDs are rebuilt.
 */
export function validateBudget(raw) {
  if (!isRecord(raw)) throw new Error('The budget must be a JSON object.');
  if (raw.version !== VERSION) throw new Error('This budget version is not supported. Expected version 1.');
  const currency = checkCurrency(raw.currency);
  const title = checkText(raw.title, 'Budget title');
  if (!Array.isArray(raw.sections)) throw new Error('The budget must contain a sections list.');
  if (raw.sections.length > MAX_SECTIONS) throw new Error(`A budget can contain up to ${MAX_SECTIONS} sections.`);

  const seenIds = new Set();
  function uniqueId(rawId) {
    let id = typeof rawId === 'string' ? rawId.trim() : '';
    if (!/^[A-Za-z0-9_-][A-Za-z0-9._:-]{0,119}$/.test(id) || seenIds.has(id)) {
      do { id = createId(); } while (seenIds.has(id));
    }
    seenIds.add(id);
    return id;
  }

  const sections = raw.sections.map((section, sectionIndex) => {
    const sectionLabel = `Section ${sectionIndex + 1}`;
    if (!isRecord(section)) throw new Error(`${sectionLabel} must be an object.`);
    const id = uniqueId(section.id);
    const name = checkText(section.name, `${sectionLabel} name`);
    const amount = checkAmount(section.amount, `${sectionLabel} amount`);
    if (!Array.isArray(section.items)) throw new Error(`${sectionLabel} must contain an items list.`);
    if (section.items.length > MAX_ITEMS) throw new Error(`${sectionLabel} can contain up to ${MAX_ITEMS} items.`);
    const items = section.items.map((item, itemIndex) => {
      const itemLabel = `${sectionLabel}, item ${itemIndex + 1}`;
      if (!isRecord(item)) throw new Error(`${itemLabel} must be an object.`);
      return {
        id: uniqueId(item.id),
        name: checkText(item.name, `${itemLabel} name`),
        amount: checkAmount(item.amount, `${itemLabel} amount`),
      };
    });
    return { id, name, amount, items };
  });

  // Reject imports whose individual values are valid but whose aggregate
  // would otherwise silently lose precision.
  getBudgetTotals(sections);
  return { version: VERSION, currency, title, sections };
}

export function serialiseBudget(budget) {
  const data = validateBudget(budget);
  return `${JSON.stringify({ app: 'ZukiCalc', exportedAt: new Date().toISOString(), ...data }, null, 2)}\n`;
}

export function parseBudgetBackup(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    throw new Error('This backup is empty. Choose a ZukiCalc JSON backup.');
  }
  if (text.length > MAX_BACKUP_LENGTH) throw new Error('This backup is too large. Choose a file smaller than 10 MB.');
  let raw;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('This file is not valid JSON. Choose a ZukiCalc JSON backup.');
  }
  if (isRecord(raw) && 'app' in raw && raw.app !== 'ZukiCalc') {
    throw new Error('This file is not a ZukiCalc backup.');
  }
  return validateBudget(raw);
}
