// Runs an Excel import end to end: read, check, plan, then apply (or just report in a dry run).
import { copyImportPictures, maxCopies } from './pictures.js';
import { badRequest } from '../../../shared/lib/http.js';
import * as limits from '../store/limits.js';
import * as subscription from '../../../shared/services/store/subscription.js';
import * as filterRepo from '../../../shared/repos/filterRepo.js';
import { getConfig, resolveOptionKeys } from '../../../shared/services/siteConfig/index.js';
import { sanitizeConfig } from '../../../shared/services/siteConfig/sanitize.js';
import { applyPlan } from './apply.js';
import * as restaurant from '../../../shared/services/restaurant/index.js';
import { assertFree } from '../../../shared/services/products/barcodes.js';
import { filterCapCheck, planCategories, planFilters, planProducts } from './catalog.js';
import { readHomeRows, readStoreSheet } from './storeSheet.js';
import {
  branchStatements,
  levelStatements,
  peopleStatements,
  planBranches,
  planCashiers,
  planDiscounts,
  planLevels,
  planPharmacists,
  planStaff,
  planWarehouses,
  planWarehouseStaff,
  warehouseStatements,
} from './extras.js';
import { planFbr } from './fbr.js';
import { planTax } from './tax.js';

const MAX_ROWS = 5000;
const NAMES = [
  'store',
  'homerows',
  'categories',
  'filters',
  'products',
  'variants',
  'branches',
  'warehouses',
  'warehousestaff',
  'stocklevels',
  'cashiers',
  'pharmacists',
  'branchstaff',
  'promotions',
  'coupons',
  'fbr',
  'fbroutlets',
];

// Accepts { mode: 'merge' | 'replace', sheets: { Store: [...], Categories: [...], ... } } (rows are objects, header names lower-cased).
// dry = true: validate and report what would happen, change nothing.
export async function runImport(db, body, { dry, env = null, fetchFn }) {
  const sheets = {};
  for (const [name, rows] of Object.entries(body.sheets || {})) {
    const key = name.toLowerCase().replace(/[^a-z]/g, '');
    if (!NAMES.includes(key)) continue;
    if (!Array.isArray(rows)) throw badRequest(`Sheet ${name} is not a list of rows`);
    if (rows.length > MAX_ROWS)
      throw badRequest(`Sheet ${name} has more than ${MAX_ROWS} rows. Split the file.`);
    sheets[key] = rows;
  }
  if (!Object.keys(sheets).length)
    throw badRequest(
      'No known sheets found. Expected: Store, Categories, Filters, Products, Variants.',
    );
  const replace = body.mode === 'replace';
  if (replace && !(sheets.products && sheets.categories))
    throw badRequest('Replace mode needs both the Categories and Products sheets in the file.');
  const replaceFilters = replace && !!sheets.filters;
  const errors = [];
  const warnings = [];

  const [exCats, exFilters, exProducts, exVariants] = await Promise.all([
    replace ? [] : db.all('SELECT id, name, slug FROM categories'),
    filterRepo.listAll(db),
    replace ? [] : db.all('SELECT id, slug FROM products'),
    replace
      ? []
      : db.all('SELECT id, product_id, size, color, extra, cost_price FROM product_variants'),
  ]);
  const survivingFilters = replaceFilters
    ? exFilters.filter((exFilter) => exFilter.type !== 'custom')
    : exFilters;

  const store = await readStoreSheet(db, sheets.store, warnings, errors);
  const config = readHomeRows(sheets.homerows, store.config, errors);

  const categories = planCategories(sheets.categories || [], exCats, errors);
  const allCats = [
    ...exCats.filter((exCat) => !categories.some((category) => category.id === exCat.id)),
    ...categories,
  ];
  const productRows = sheets.products || [];
  const fp = planFilters(
    sheets.filters || [],
    productRows,
    survivingFilters,
    errors,
    warnings,
    config?.options || {},
  );
  const branchPlan = await planBranches(db, sheets.branches, errors, warnings);
  const branchMode = branchPlan.mode.enabled;
  const warehousePlan = await planWarehouses(db, sheets.warehouses, errors, warnings);
  const whMode = warehousePlan.mode.enabled && branchMode;
  const places = [
    ...(branchPlan.all || []).map((item) => ({ ...item, type: 'branch' })),
    ...(whMode ? (warehousePlan.all || []).map((item) => ({ ...item, type: 'warehouse' })) : []),
  ];
  const branches = branchMode ? places : null; // existing + new branches and warehouses (id, name, type): what "stock:<name>" columns refer to
  if (config) await resolveOptionKeys(db, config); // new extra options get their key now, so the Variants sheet can fill them
  const extraDefs = (config || (await getConfig(db))).options.extra || [];
  // a restaurant has a menu, not stock: every imported item is available whatever the sheet says about stock
  const menu = (await restaurant.getConfig(db)).enabled;
  const menuRows = (rows) =>
    menu ? rows.map((row) => ({ ...row, stock: restaurant.MENU_STOCK })) : rows;
  const { products, filterCols } = planProducts(
    menuRows(productRows),
    menuRows(sheets.variants || []),
    allCats,
    exProducts,
    exVariants,
    fp,
    errors,
    warnings,
    branches,
    extraDefs,
  );
  if (!errors.length) {
    try {
      await assertFree(
        db,
        products.flatMap((product) =>
          product.variants.map((variant) => ({ variantId: variant.id, barcode: variant.barcode })),
        ),
      );
    } catch (error) {
      errors.push({ sheet: 'Variants', message: error.message });
    }
  }
  if (
    branchMode &&
    [...productRows, ...(sheets.variants || [])].some(
      (item) =>
        item.stock != null &&
        item.stock !== '' &&
        !Object.entries(item).some(
          ([key, value]) => key.startsWith('stock:') && value != null && value !== '',
        ),
    ) &&
    !errors.length
  )
    warnings.push({
      sheet: 'Variants',
      message:
        'This store keeps stock per branch, so the plain stock column is ignored. Use columns named stock:<branch name> instead.',
    });
  if (!whMode && products.some((product) => product.has_expiry))
    warnings.push({
      sheet: 'Products',
      message: 'has_expiry was ignored: warehouses are not switched on for this store.',
    });
  filterCapCheck(fp, errors);

  // people and promotions (they refer to branches and products, so they are planned last)
  const catalog = [
    ...products.map((product) => ({
      id: product.id,
      name: product.name,
      slug: product.slug,
      variants: product.variants.map((variant) => ({
        id: variant.id,
        size: variant.size,
        color: variant.color,
      })),
    })),
    ...(replace ? [] : await existingCatalog(db, products)),
  ];
  const cashiers = await planCashiers(db, sheets.cashiers, branchPlan.all, errors, warnings);
  const pharmacists = await planPharmacists(db, sheets.pharmacists, errors, warnings);
  const staff = await planStaff(db, sheets.branchstaff, branchPlan.all, errors, warnings);
  const whStaff = await planWarehouseStaff(
    db,
    sheets.warehousestaff,
    warehousePlan.all,
    errors,
    warnings,
  );
  const levels = await planLevels(db, sheets.stocklevels, catalog, places, errors, warnings);
  const discounts = await planDiscounts(db, {
    promoRows: sheets.promotions,
    couponRows: sheets.coupons,
    catalog,
    replace,
    errors,
    warnings,
  });
  if (discounts) {
    const cap = (await limits.getLimits(db)).promotions;
    const added = discounts.filter((discount) => !discount.id || replace).length;
    const have = replace ? 0 : await limits.countOf(db, 'promotions');
    if (cap && have + added > cap)
      errors.push({
        sheet: 'Promotions',
        message: `${limits.limitMessage('promotions', cap, await subscription.status(db))} The store has ${have} and this file adds ${added} new.`,
      });
  }

  let finalConfig = null;
  if (config) {
    try {
      finalConfig = sanitizeConfig(config);
    } catch (error) {
      errors.push({ sheet: 'Store', message: error.message });
    }
  }

  const taxPlan = await planTax(db, { products, errors }); // before FBR: it takes the tax_rate cell
  const fbrPlan = await planFbr(db, {
    rows: sheets.fbr,
    outlets: sheets.fbroutlets,
    products,
    branches: branchPlan.all,
    errors,
    warnings,
  });
  const plan = {
    taxOn: taxPlan.on,
    fbr: fbrPlan,
    replace,
    replaceFilters,
    settings: store.settings,
    config: finalConfig,
    categories,
    filters: fp.filters,
    products,
    touchValues: filterCols.length > 0,
    pre: [
      ...branchStatements(branchPlan.plan || []),
      ...warehouseStatements(warehousePlan.plan || [], warehousePlan.hadCentral),
    ],
    post: [
      ...peopleStatements(cashiers, 'cashier'),
      ...peopleStatements(pharmacists, 'pharmacist'),
      ...peopleStatements(staff, 'branch'),
      ...peopleStatements(whStaff, 'warehouse'),
      ...levelStatements(levels),
    ],
    expiry: whMode
      ? products
          .filter((product) => product.has_expiry !== undefined)
          .map((product) => ({ id: product.id, on: !!product.has_expiry }))
      : [],
    discounts,
  };
  const summary = {
    mode: replace ? 'replace' : 'merge',
    store: !!finalConfig || Object.keys(store.settings).length > 0,
    categories: {
      new: categories.filter((category) => category.isNew).length,
      updated: categories.filter((category) => !category.isNew).length,
    },
    filters: {
      new: fp.filters.filter((filter) => filter.isNew).length,
      updated: fp.filters.filter((filter) => !filter.isNew && filter.touched).length,
    },
    products: {
      new: products.filter((product) => product.isNew).length,
      updated: products.filter((product) => !product.isNew).length,
    },
    variants: products.reduce((total, product) => total + product.variants.length, 0),
    ...Object.fromEntries(
      [
        ['branches', branchPlan.plan],
        ['warehouses', warehousePlan.plan],
        ['warehouse staff', whStaff],
        ['cashiers', cashiers],
        ['pharmacists', pharmacists],
        ['staff', staff],
      ]
        .filter(([, line]) => line)
        .map(([key, line]) => [
          key,
          {
            new: line.filter((item) => item.isNew).length,
            updated: line.filter((item) => !item.isNew).length,
          },
        ]),
    ),
    ...(discounts
      ? {
          promotions: {
            new: discounts.filter(
              (discount) => discount.sheet === 'Promotions' && (!discount.id || replace),
            ).length,
            updated: discounts.filter(
              (discount) => discount.sheet === 'Promotions' && discount.id && !replace,
            ).length,
          },
          coupons: {
            new: discounts.filter(
              (discount) => discount.sheet === 'Coupons' && (!discount.id || replace),
            ).length,
            updated: discounts.filter(
              (discount) => discount.sheet === 'Coupons' && discount.id && !replace,
            ).length,
          },
        }
      : {}),
  };
  // the store's plan: counted on the server, so a hand-made request cannot get around it either
  errors.push(
    ...(await limits.importErrors(db, {
      newProducts: summary.products.new,
      newCategories: summary.categories.new,
      mostVariants: Math.max(0, ...plan.products.map((product) => product.variants.length)),
      replace,
    })),
  );
  if (errors.length)
    return { ok: false, applied: false, errors: errors.slice(0, 200), warnings, summary };
  if (dry) return { ok: true, applied: false, errors: [], warnings, summary };
  const pictures = await copyImportPictures(env, plan, { fetchFn });
  await applyPlan(db, plan);
  if (pictures.left)
    warnings.push({
      sheet: 'Products',
      message: `${pictures.left} picture${pictures.left === 1 ? ' was' : 's were'} kept as a web address (the link did not work, the file is not a JPG, PNG or WebP, or one import copies at most ${maxCopies(env)}). Copy the rest with POST /api/admin/migrate/images.`,
    });
  return { ok: true, applied: true, errors: [], warnings, summary, pictures };
}

// Products that stay as they are (merge mode) and are not in this file, so promotions can still point at them.
async function existingCatalog(db, planned) {
  const ids = new Set(planned.map((item) => item.id));
  const [ps, vs] = await Promise.all([
    db.all('SELECT id, name, slug FROM products'),
    db.all('SELECT id, product_id, size, color FROM product_variants'),
  ]);
  return ps
    .filter((item) => !ids.has(item.id))
    .map((item) => ({
      id: item.id,
      name: item.name,
      slug: item.slug,
      variants: vs
        .filter((entry) => entry.product_id === item.id)
        .map((entry) => ({ id: entry.id, size: entry.size, color: entry.color })),
    }));
}
