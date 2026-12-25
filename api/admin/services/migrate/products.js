// Records from any source (see index.js) -> the sheets our importer already reads, then the importer does the checking and saving.
// So a migrated product goes through exactly the same rules as one from an Excel file: same limits, same errors, same warnings.
import { runImport } from '../importer/index.js';
import { slugify } from '../../../shared/lib/slug.js';

const SIZE = /size|سائز|waist|length|\bage\b/i;
const COLOR = /colou?r|رنگ|shade/i;

// Options a source has (Size, Colour, Material...) -> our two variant options. A third option is joined onto the size, so no
// choice is lost and every variant stays distinct.
export function sizeAndColor(options, taken = new Set()) {
  const entries = Object.entries(options || {});
  let size = entries.find(([key]) => SIZE.test(key));
  let color = entries.find(([key]) => COLOR.test(key));
  const rest = entries.filter((entry) => entry !== size && entry !== color);
  if (!size && rest.length) size = rest.shift();
  if (!color && rest.length) color = rest.shift();
  const extra = rest.map(([, value]) => value);
  const sz = [size?.[1], ...extra].filter(Boolean).join(' / ');
  return { size: sz || 'Standard', color: color?.[1] || 'Standard' };
}

export function toSheets(products, { warnings = [] } = {}) {
  const cats = new Map();
  const rows = [];
  const variants = [];
  for (const product of products) {
    const cat = (product.category || 'Imported').trim().slice(0, 60) || 'Imported';
    const ck = slugify(cat);
    if (!cats.has(ck))
      cats.set(ck, { name: cat, image_url: product.category_image || '', active: 'yes' });
    const vs = product.variants.length ? product.variants : [{ price: 0, stock: 0, options: {} }];
    const priced = vs.map((item) => (item.price > 0 ? item.price : 0));
    const lowest = Math.min(...priced.filter(Boolean), Infinity);
    let price = Number.isFinite(lowest) ? lowest : 0;
    if (price < 1) {
      price = 1;
      warnings.push({
        sheet: 'Products',
        message: `"${product.name}" had a price of 0 in the source. It was added at Rs. 1: set the real price.`,
      });
    }
    const base = vs.find((item) => item.price === price) || vs[0];
    rows.push({
      name: product.name,
      slug: product.slug || slugify(product.name),
      category: cat,
      description: product.description || '',
      price,
      compare_at_price: base.compare_at > price ? base.compare_at : '',
      cost_price: base.cost || '',
      images: (product.images || []).slice(0, 8).join('\n'),
      active: product.active === false ? 'no' : 'yes',
    });
    const seen = new Set();
    for (const item of vs) {
      let { size, color } = sizeAndColor(item.options);
      let lowerCase = `${size}|${color}`.toLowerCase();
      for (let counter = 2; seen.has(lowerCase); counter++) {
        size = `${size} (${counter})`;
        lowerCase = `${size}|${color}`.toLowerCase();
      }
      seen.add(lowerCase);
      variants.push({
        product: product.slug || slugify(product.name),
        size,
        color,
        sku: item.sku || '',
        barcode: item.barcode || '',
        stock: item.stock ?? 0,
        price: item.price > 0 && item.price !== price ? item.price : '',
        cost_price: item.cost || '',
      });
    }
  }
  return { Categories: [...cats.values()], Products: rows, Variants: variants };
}

export async function importProducts(db, products, { dry }) {
  const warnings = [];
  const sheets = toSheets(products, { warnings });
  // a category the importer already has keeps its picture when this batch brings none (the importer would blank it)
  const have = new Map(
    (await db.all('SELECT slug, image_url FROM categories')).map((item) => [
      item.slug,
      item.image_url,
    ]),
  );
  for (const Category of sheets.Categories)
    if (!Category.image_url) Category.image_url = have.get(slugify(Category.name)) || '';
  const currentImport = await runImport(db, { mode: 'merge', sheets }, { dry });
  return {
    errors: currentImport.errors || [],
    warnings: [...warnings, ...(currentImport.warnings || [])],
    summary: currentImport.summary,
    applied: !!currentImport.applied,
    count: products.length,
  };
}
