// Runs one report by name and lists the choices (branches, cashiers...) the report screen offers.
import { notFound } from '../../../shared/lib/http.js';
import { trackingOn } from '../../../shared/services/stock/ledger.js';
import { getConfig as getTaxConfig } from '../../../shared/services/tax/index.js';
import { REPORTS, STATUSES } from './list.js';
import { parseFilters, parseRange } from './query.js';
import { buildExtra } from './extra.js';
import { loadOrders } from './data.js';
import { bucketKey, customerKey } from './measures.js';
import { categories, payments, products, summary, taxReport } from './sales.js';
import {
  branches,
  cashiers,
  customers,
  discounts,
  locations,
  returns,
  stock,
} from './breakdowns.js';

// Report name -> the function that builds it.
const EXTRA = buildExtra({ loadOrders, customerKey, bucketKey });

export const RUN = {
  ...EXTRA,
  summary,
  products,
  categories,
  payments,
  branches,
  cashiers,
  customers,
  discounts,
  returns,
  locations,
  stock,
  tax: taxReport,
};

export async function runReport(db, type, query = {}) {
  if (!REPORTS.includes(type)) throw notFound('Unknown report');
  if (type === 'tax' && (await getTaxConfig(db)).mode === 'none')
    throw notFound('Sales tax is not turned on');
  if (type === 'branches') {
    const result = await db
      .first('SELECT branches_enabled FROM store_fulfilment WHERE id = 1')
      .catch(() => null);
    if (!Number(result?.branches_enabled)) throw notFound('Branches are not switched on');
  }
  if (['writeoffs', 'expiry'].includes(type) && !(await trackingOn(db)))
    throw notFound('Stock tracking is not switched on');
  if (type === 'transfers') {
    const where = await db
      .first('SELECT enabled FROM store_warehouse WHERE id = 1')
      .catch(() => null);
    if (!Number(where?.enabled)) throw notFound('Warehouses are not switched on');
  }
  if (type === 'cashiers' || type === 'shifts') {
    const result = await db
      .first('SELECT pos_enabled FROM store_pos WHERE id = 1')
      .catch(() => null);
    if (!Number(result?.pos_enabled)) throw notFound('The till is not switched on');
  }
  const range = parseRange(query);
  const filters = parseFilters(query);
  const data = await RUN[type](db, range, filters);
  return {
    report: type,
    from: range.from,
    to: range.to,
    days: range.days,
    tz: range.tz,
    filters: { ...filters, search: filters.search },
    ...data,
  };
}

// What the filters can offer: branches, categories and which add-ons are on.
export async function reportOptions(db) {
  const [branches, categoriesList, pos, warehouses] = await Promise.all([
    db.all('SELECT id, name FROM branches ORDER BY name').catch(() => []),
    db.all('SELECT id, name FROM categories ORDER BY name'),
    db.first('SELECT pos_enabled FROM store_pos WHERE id = 1').catch(() => null),
    db.all('SELECT id, name FROM warehouses ORDER BY name').catch(() => []),
  ]);
  const methods = await db.all(
    'SELECT DISTINCT payment_method AS m FROM orders ORDER BY payment_method',
  );
  return {
    branches,
    warehouses,
    categories: categoriesList,
    payment_methods: methods.map((method) => method.m),
    pos: !!Number(pos?.pos_enabled),
    tax: (await getTaxConfig(db)).mode !== 'none',
    statuses: STATUSES,
  };
}
