// Reads the Excel sheets for categories, filters and products and works out what to add, change or reject.
import { normalizeBarcode } from '../../../shared/services/products/barcodes.js';
import { LIMITS } from '../../../shared/lib/limits.js';
import { newId } from '../../../shared/lib/ids.js';
import { slugify } from '../../../shared/lib/slug.js';
import { MAX_FILTERS, RESERVED_SLUGS } from '../../../shared/repos/filterRepo.js';
import { bool, int, list, norm, str } from './cells.js';
import { toIso } from '../../../shared/services/products/launch.js';
import { extraSignature } from '../../../shared/lib/options.js';

const DISPLAYS = ['chips', 'list', 'swatches'];

function uniq(base, taken) {
  let slug = slugify(base);
  const root = slug;
  for (let counter = 2; taken.has(slug); counter++) slug = `${root}-${counter}`;
  taken.add(slug);
  return slug;
}

// Categories sheet -> plan. `existing` = rows already in the database ([] in replace mode).
export function planCategories(rows, existing, errors) {
  const bySlug = new Map(existing.map((item) => [item.slug, item]));
  const taken = new Set(existing.map((item) => item.slug));
  const out = [];
  const seen = new Set();
  for (const row of rows) {
    const name = str(row.name);
    if (!name) {
      errors.push({ sheet: 'Categories', row: row.__row, message: 'name is required' });
      continue;
    }
    const wanted = slugify(str(row.slug) || name);
    if (seen.has(wanted)) {
      errors.push({ sheet: 'Categories', row: row.__row, message: `duplicate category "${name}"` });
      continue;
    }
    seen.add(wanted);
    const found = bySlug.get(wanted);
    const active = bool(row.active, 1);
    const order = int(row.sort_order);
    if (active === null)
      errors.push({ sheet: 'Categories', row: row.__row, message: 'active must be yes or no' });
    if (Number.isNaN(order))
      errors.push({ sheet: 'Categories', row: row.__row, message: 'sort_order must be a number' });
    out.push({
      id: found?.id || newId(),
      isNew: !found,
      name,
      slug: found ? found.slug : uniq(wanted, taken),
      image_url: str(row.image_url) || null,
      sort_order: order ?? out.length,
      is_active: active ?? 1,
    });
  }
  return out;
}

// "Black:#111111, White:#ffffff" -> [{label, swatch}]
function parseValues(cell, ref, errors) {
  const seen = new Set();
  const out = [];
  for (const part of list(cell)) {
    const [label, hex] = part.split(':').map((currentPart) => currentPart.trim());
    if (!label) continue;
    if (seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    if (hex && !/^#[0-9a-f]{6}$/i.test(hex))
      errors.push({ ...ref, message: `"${hex}" is not a colour like #1f2347` });
    out.push({
      label: label.slice(0, 40),
      swatch: hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex : null,
    });
  }
  return out;
}

// Custom filters from the Filters sheet + any `filter:<Label>` product columns. Returns { filters, byLabel }.
export function planFilters(rows, productRows, existing, errors, warnings, options = {}) {
  const custom = existing.filter((item) => item.type === 'custom');
  const taken = new Set([...RESERVED_SLUGS, ...existing.map((item) => item.slug)]);
  const byLabel = new Map();
  const filters = [];
  let maxOrder = Math.max(0, ...existing.map((item) => item.sort_order || 0));

  const ensure = (label, ref, implicit) => {
    const key = norm(label);
    if (byLabel.has(key)) return byLabel.get(key);
    const found = custom.find((entry) => norm(entry.label) === key);
    // Built-in Size / Colour filters: only their values (e.g. colour swatches) can be imported.
    const builtin = found
      ? null
      : existing.find(
          (entry) =>
            entry.type !== 'custom' &&
            (norm(entry.label) === key ||
              (entry.type === 'size' && (key === 'size' || key === norm(options.option1))) ||
              (entry.type === 'color' &&
                (key === 'color' || key === 'colour' || key === norm(options.option2)))),
        );
    if (builtin && !['size', 'color'].includes(builtin.type)) {
      errors.push({
        ...ref,
        message: `"${label}" is a built-in filter and can't be imported here`,
      });
      return null;
    }
    const item =
      found || builtin
        ? {
            id: (found || builtin).id,
            isNew: false,
            builtin: !!builtin,
            label: (found || builtin).label,
            slug: (found || builtin).slug,
            display: (found || builtin).display,
            collapsed: (found || builtin).collapsed ? 1 : 0,
            active: (found || builtin).is_active ? 1 : 0,
            values: (found || builtin).values.map((value) => ({
              id: value.id,
              isNew: false,
              label: value.label,
              slug: value.slug,
              swatch: value.swatch,
            })),
            touched: false,
          }
        : {
            id: newId(),
            isNew: true,
            label: label.slice(0, 40),
            slug: uniq(label, taken),
            display: 'chips',
            collapsed: 0,
            active: 1,
            values: [],
            order: ++maxOrder,
            touched: true,
          };
    if (implicit && item.isNew)
      warnings.push({
        ...ref,
        message: `Filter "${label}" was created automatically from the product column`,
      });
    byLabel.set(key, item);
    filters.push(item);
    return item;
  };
  const addValue = (item, label, swatch = null) => {
    const hit = item.values.find((value) => norm(value.label) === norm(label));
    if (hit) {
      if (swatch && !hit.swatch) {
        hit.swatch = swatch;
        hit.changed = true;
      }
      return hit;
    }
    const used = new Set(item.values.map((value) => value.slug));
    const object = { id: newId(), isNew: true, label, slug: uniq(label, used), swatch };
    item.values.push(object);
    return object;
  };

  for (const row of rows) {
    const label = str(row.label);
    const ref = { sheet: 'Filters', row: row.__row };
    if (!label) {
      errors.push({ ...ref, message: 'label is required' });
      continue;
    }
    const currentEnsure = ensure(label, ref, false);
    if (!currentEnsure) continue;
    currentEnsure.touched = true;
    const display = norm(row.display);
    if (display) {
      if (DISPLAYS.includes(display)) currentEnsure.display = display;
      else errors.push({ ...ref, message: `display must be ${DISPLAYS.join(', ')}` });
    }
    const collapsed = bool(row.collapsed, currentEnsure.collapsed);
    const active = bool(row.active, currentEnsure.active);
    if (collapsed === null || active === null)
      errors.push({ ...ref, message: 'collapsed / active must be yes or no' });
    currentEnsure.collapsed = collapsed ?? 0;
    currentEnsure.active = active ?? 1;
    for (const item of parseValues(row.values, ref, errors))
      addValue(currentEnsure, item.label, item.swatch);
  }
  return {
    filters,
    byLabel,
    ensure,
    addValue,
    count: () => existing.length + filters.filter((filter) => filter.isNew).length,
  };
}

export function filterCapCheck(fp, errors) {
  if (fp.count() > MAX_FILTERS)
    errors.push({
      sheet: 'Filters',
      message: `This would make ${fp.count()} filters. The maximum is ${MAX_FILTERS} (built-in ones count too).`,
    });
}

// "2026-12-01" or "2026-12-01 18:00" (UTC), or any full date-time the sheet already has -> ISO. Blank = date to be announced.
function launchDate(cell) {
  const currentStr = str(cell);
  if (!currentStr) return null;
  const match = currentStr.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?$/);
  return toIso(match ? `${match[1]}T${match[2] || '00:00'}:00Z` : currentStr, 'launch_at');
}

// Products + Variants sheets -> plan.
// An empty cell leaves the barcode alone; a bad one is reported on its row.
function barcodeOf(row, errors, ref) {
  const raw = row.barcode == null ? '' : String(row.barcode).trim();
  if (!raw) return undefined;
  try {
    return normalizeBarcode(raw);
  } catch (error) {
    errors.push({ ...ref, message: error.message });
    return undefined;
  }
}

// Stores with branches: a column "stock:<branch name>" sets what that branch holds. Returns [{ branch_id, stock }] or an error text.
function branchStockOf(row, branches, errors, ref) {
  if (!branches) return [];
  const out = [];
  for (const [col, raw] of Object.entries(row)) {
    if (!col.startsWith('stock:')) continue;
    const same = (text) => norm(text).replace(/[\s_]+/g, ' '); // the browser turns header spaces into underscores
    const place = branches.find((branch) => same(branch.name) === same(col.slice(6)));
    if (!place) {
      errors.push({
        ...ref,
        message: `there is no branch or warehouse called "${col.slice(6).trim()}" (column ${col})`,
      });
      continue;
    }
    const currentInt = int(raw);
    if (currentInt == null) continue; // empty cell: leave that branch alone
    if (Number.isNaN(currentInt) || currentInt < 0) {
      errors.push({ ...ref, message: `${col} must be a whole number (0 or more)` });
      continue;
    }
    out.push({ branch_id: place.id, stock: currentInt, type: place.type || 'branch' });
  }
  return out;
}

// FBR sales tax columns on the Products sheet: hs_code, tax_rate (18% / 0% / Exempt), fbr_unit, sale_type. All optional.
const taxOf = (result) => {
  const object = {
    hs_code: str(result.hs_code),
    rate: str(result.tax_rate),
    uom: str(result.fbr_unit),
    sale_type: str(result.sale_type),
  };
  return Object.values(object).some(Boolean) ? object : null;
};
export function planProducts(
  productRows,
  variantRows,
  categories,
  existingProducts,
  existingVariants,
  fp,
  errors,
  warnings,
  branches = null,
  extraDefs = [],
) {
  const catKey = new Map();
  for (const category of categories) {
    catKey.set(norm(category.slug), category);
    catKey.set(norm(category.name), category);
  }
  const exBySlug = new Map(
    existingProducts.map((existingProduct) => [existingProduct.slug, existingProduct]),
  );
  const taken = new Set(existingProducts.map((existingProduct) => existingProduct.slug));
  const filterCols = productRows.length
    ? Object.keys(productRows[0]).filter((name) => name.startsWith('filter:'))
    : [];
  const launchCols =
    productRows.length > 0 &&
    ['upcoming', 'launch_at', 'price_tba', 'show_before_launch'].some(
      (item) => item in productRows[0],
    );

  const products = [];
  const key = new Map();
  const seen = new Set();
  for (const productRow of productRows) {
    const ref = { sheet: 'Products', row: productRow.__row };
    const name = str(productRow.name);
    if (!name) {
      errors.push({ ...ref, message: 'name is required' });
      continue;
    }
    const cat = catKey.get(norm(productRow.category));
    if (!cat) {
      errors.push({
        ...ref,
        message: `category "${str(productRow.category)}" was not found (add it to the Categories sheet)`,
      });
      continue;
    }
    // Upcoming products: columns upcoming, launch_at, price_tba, show_before_launch. Without any of those columns the
    // sheet leaves the launch settings of existing products alone; with them, a blank "upcoming" means a normal product.
    let launch;
    if (launchCols) {
      const up = bool(productRow.upcoming, 0);
      const tbaFlag = bool(productRow.price_tba, 0);
      const tease = bool(productRow.show_before_launch, 1);
      if (up === null || tbaFlag === null || tease === null)
        errors.push({
          ...ref,
          message: 'upcoming / price_tba / show_before_launch must be yes or no',
        });
      let at = null;
      try {
        at = launchDate(productRow.launch_at);
      } catch {
        errors.push({
          ...ref,
          message: 'launch_at must be a date like 2026-12-01 or 2026-12-01 18:00',
        });
      }
      if (tbaFlag && !up)
        errors.push({
          ...ref,
          message: 'price_tba only makes sense for an upcoming product (set upcoming to yes)',
        });
      launch = up
        ? { launch_at: at, price_tba: tbaFlag ? 1 : 0, teaser: tease === 0 ? 0 : 1 }
        : null;
    }
    const tba = !!launch?.price_tba;
    const price = tba ? 0 : int(productRow.price);
    if (!tba && (price == null || Number.isNaN(price) || price < 1)) {
      errors.push({
        ...ref,
        message:
          'price must be a whole number above 0 (or set price_tba to yes for an upcoming product)',
      });
      continue;
    }
    if (price > LIMITS.price) {
      errors.push({
        ...ref,
        message: `price can be at most ${LIMITS.price.toLocaleString('en-US')}`,
      });
      continue;
    }
    const compare = int(productRow.compare_at_price);
    if (Number.isNaN(compare))
      errors.push({ ...ref, message: 'compare_at_price must be a number' });
    // purchase price: blank (or no column) keeps what is already saved
    const cost = int(productRow.cost_price);
    if (Number.isNaN(cost) || (cost != null && (cost < 0 || cost > LIMITS.price)))
      errors.push({
        ...ref,
        message: `cost_price must be a whole number from 0 to ${LIMITS.price.toLocaleString('en-US')}`,
      });
    const wanted = slugify(str(productRow.slug) || name);
    if (seen.has(wanted)) {
      errors.push({ ...ref, message: `duplicate product "${name}" (same slug "${wanted}")` });
      continue;
    }
    seen.add(wanted);
    const found = exBySlug.get(wanted);
    const active = bool(productRow.active, 1);
    const featured = bool(productRow.featured, 0);
    if (active === null || featured === null)
      errors.push({ ...ref, message: 'active / featured must be yes or no' });
    // Pharmacy: rx_required (yes/no). No column or a blank cell leaves the product's flag as it is.
    const expiryCell =
      productRow.has_expiry == null || String(productRow.has_expiry).trim() === ''
        ? undefined
        : bool(productRow.has_expiry, 0);
    if (expiryCell === null) errors.push({ ...ref, message: 'has_expiry must be yes or no' });
    const rxCell =
      productRow.rx_required == null || String(productRow.rx_required).trim() === ''
        ? undefined
        : bool(productRow.rx_required, 0);
    if (rxCell === null) errors.push({ ...ref, message: 'rx_required must be yes or no' });
    const stock = int(productRow.stock);
    if (Number.isNaN(stock) || (stock != null && stock < 0))
      errors.push({ ...ref, message: 'stock must be a whole number' });

    const valueIds = [];
    for (const col of filterCols) {
      const cells = list(productRow[col]);
      if (!cells.length) continue;
      const ensure = fp.ensure(col.slice(7).trim(), ref, true);
      if (!ensure) continue;
      for (const label of cells) valueIds.push(fp.addValue(ensure, label).id);
    }
    const object = {
      id: found?.id || newId(),
      isNew: !found,
      slug: found ? found.slug : uniq(wanted, taken),
      category_id: cat.id,
      name: name.slice(0, 150),
      description: str(productRow.description).slice(0, 4000) || null,
      price,
      compare_at_price: !tba && compare && compare > price ? compare : null,
      launch,
      cost_price: cost == null || Number.isNaN(cost) ? undefined : cost,
      images: list(productRow.images).slice(0, 8),
      is_active: active ?? 1,
      is_featured: featured ?? 0,
      rx_required: rxCell === null ? undefined : rxCell,
      has_expiry: expiryCell === null ? undefined : expiryCell,
      tax: taxOf(productRow),
      valueIds: [...new Set(valueIds)],
      variants: [],
      stock,
      barcode: barcodeOf(productRow, errors, ref),
      branchStock: branchStockOf(productRow, branches, errors, ref),
      __row: productRow.__row,
    };
    products.push(object);
    key.set(norm(object.slug), object);
    key.set(norm(object.name), object);
  }

  const exVarByProduct = new Map();
  for (const existingVariant of existingVariants)
    (
      exVarByProduct.get(existingVariant.product_id) ||
      exVarByProduct.set(existingVariant.product_id, []).get(existingVariant.product_id)
    ).push(existingVariant);

  for (const variantRow of variantRows) {
    const ref = { sheet: 'Variants', row: variantRow.__row };
    const product = key.get(norm(variantRow.product));
    if (!product) {
      errors.push({
        ...ref,
        message: `product "${str(variantRow.product)}" was not found in the Products sheet`,
      });
      continue;
    }
    let stock = int(variantRow.stock);
    if (branches)
      stock = 0; // branch stores: stock is per branch (stock:<branch> columns); a plain stock column is ignored
    else if (stock == null || Number.isNaN(stock) || stock < 0) {
      errors.push({ ...ref, message: 'stock must be a whole number (0 or more)' });
      continue;
    }
    const vprice = int(variantRow.price);
    if (Number.isNaN(vprice) || (vprice != null && vprice < 1)) {
      errors.push({
        ...ref,
        message: 'price must be a whole number above 0 (or empty for the product price)',
      });
      continue;
    }
    const vcost = int(variantRow.cost_price);
    if (Number.isNaN(vcost) || (vcost != null && (vcost < 0 || vcost > LIMITS.price))) {
      errors.push({
        ...ref,
        message: 'cost_price must be a whole number (or empty for the product purchase price)',
      });
      continue;
    }
    const size = str(variantRow.size).slice(0, 30) || 'Standard';
    const color = str(variantRow.color).slice(0, 40) || 'Standard';
    // extra product options: one column per option, named like the option (Material, Style ...)
    const extra = {};
    for (const extraDef of extraDefs) {
      const cell = str(
        variantRow[extraDef.key] ?? variantRow[norm(extraDef.label).replace(/\s+/g, '_')],
      ).slice(0, 40);
      if (cell) extra[extraDef.key] = cell;
    }
    if (
      product.variants.some(
        (variant) =>
          norm(variant.size) === norm(size) &&
          norm(variant.color) === norm(color) &&
          extraSignature(variant.extra) === extraSignature(extra),
      )
    ) {
      errors.push({
        ...ref,
        message: `duplicate variant ${[size, color, ...Object.values(extra)].join(' / ')} for "${product.name}"`,
      });
      continue;
    }
    const old = (exVarByProduct.get(product.id) || []).find(
      (item) =>
        norm(item.size) === norm(size) &&
        norm(item.color) === norm(color) &&
        extraSignature(item.extra) === extraSignature(extra),
    );
    product.variants.push({
      id: old?.id || newId(),
      size,
      color,
      extra,
      sku: str(variantRow.sku).slice(0, 60) || null,
      barcode: barcodeOf(variantRow, errors, ref),
      stock,
      branchStock: branchStockOf(variantRow, branches, errors, ref),
      price:
        vprice != null && vprice !== product.price && !product.launch?.price_tba ? vprice : null,
      cost_price: vcost ?? old?.cost_price ?? null,
    });
  }
  for (const product of products) {
    if (product.variants.length) continue;
    if (product.stock == null && !branches)
      warnings.push({
        sheet: 'Products',
        row: product.__row,
        message: `"${product.name}" has no variants and no stock value; it was added with stock 0`,
      });
    const old = (exVarByProduct.get(product.id) || []).find(
      (item) => item.size === 'Standard' && item.color === 'Standard',
    );
    product.variants.push({
      id: old?.id || newId(),
      size: 'Standard',
      color: 'Standard',
      sku: null,
      barcode: product.barcode,
      stock: branches ? 0 : (product.stock ?? 0),
      branchStock: product.branchStock || [],
      cost_price: old?.cost_price ?? null,
    });
  }
  return { products, filterCols };
}
