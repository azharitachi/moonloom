// Finds products, variants, branches and warehouses by NAME, so the demo steps read like a story.
import { must } from './lib.mjs';

export async function loadContext(admin) {
  const settings = must(await admin('GET', '/settings?parts=all'), 'settings');
  const flags = {
    branches: !!settings.branches,
    pos: !!settings.pos,
    rx: !!settings.rx,
    warehouses: !!settings.warehouses,
  };
  const byName = new Map();
  for (let page = 1; page < 20; page++) {
    const currentMust = must(
      await admin('GET', `/admin/products?limit=50&page=${page}`),
      'products',
    );
    for (const item of currentMust.items) byName.set(item.name, item);
    if (currentMust.items.length < 50) break;
  }
  const details = new Map();
  const product = async (name) => {
    if (!byName.has(name))
      throw new Error(`The product "${name}" is not in the store. Import full-store.xlsx first.`);
    if (!details.has(name))
      details.set(
        name,
        must(await admin('GET', `/admin/products/${byName.get(name).id}`), name).product,
      );
    return details.get(name);
  };
  // one variant of a product; size and colour are optional when the product has just one
  const variant = async (name, size, color) => {
    const currentProduct = await product(name);
    const value = currentProduct.variants.find(
      (currentVariant) =>
        (size == null || currentVariant.size === size) &&
        (color == null || currentVariant.color === color),
    );
    if (!value) throw new Error(`${name}: no variant ${size || ''} ${color || ''}`);
    return value;
  };
  const named = (items) => Object.fromEntries((items || []).map((item) => [item.name, item]));
  const branches = flags.branches
    ? named(must(await admin('GET', '/admin/branches'), 'branches').items)
    : {};
  const warehouses = flags.warehouses
    ? named(must(await admin('GET', '/admin/warehouses'), 'warehouses').items)
    : {};
  return { flags, product, variant, branches, warehouses };
}
