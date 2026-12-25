// Turns a store-type profile into the list of categories and products to create. Pure: no network.
import { profileById } from './profiles/index.mjs';

// profile: a profile object. want: { categories, products, tag, rx } (rx = prescription products are allowed in this store)
// returns [{ name, products: [{ name, price, cost, opts, stock, rx, expiry, soldOut, hidden }] }]
// Exactly `n` option pairs for a product: its own first, then every other mix of its own option values, then plain extras.
export function variantsOf(item, number) {
  const seen = new Set();
  const out = [];
  const add = (value, other) => {
    const text = `${value}|${other}`;
    if (!seen.has(text) && out.length < number) {
      seen.add(text);
      out.push([value, other]);
    }
  };
  for (const [value, other] of item.opts) add(value, other);
  const as = [...new Set(item.opts.map((opt) => opt[0]))];
  const bs = [...new Set(item.opts.map((opt) => opt[1]))];
  for (const entry of as) for (const element of bs) add(entry, element);
  for (let thirdIndex = 2; out.length < number; thirdIndex++) add(`Option ${thirdIndex}`, bs[0]);
  return out;
}

// variants: a number, or { min, max }. Products take every count in the range in turn, so a run shows them all.
function variantCount(variants, number) {
  if (!variants) return 0;
  if (typeof variants === 'number') return variants;
  return variants.min + (number % (variants.max - variants.min + 1));
}

export function buildCatalogue(profile, { categories, products, tag, rx = false, variants = 0 }) {
  const base = profile.categories;
  const nCats = Math.min(categories, products > 0 ? Math.max(1, categories) : categories);
  const out = [];
  for (let index = 0; index < nCats; index++) {
    const round = Math.floor(index / base.length);
    out.push({
      src: base[index % base.length],
      name: `${base[index % base.length].name}${round ? ` ${round + 1}` : ''} (gen ${tag})`,
      products: [],
      taken: 0,
    });
  }
  if (!out.length) return [];
  // round robin, so every category gets products even in a small run
  for (let counter = 0; counter < products; counter++) {
    const item = out[counter % out.length];
    const list = item.src.items;
    const round = Math.floor(item.taken / list.length);
    const it = list[item.taken % list.length];
    item.taken++;
    item.products.push({
      ...it,
      name: `${it.name}${round ? ` ${round + 1}` : ''} (${tag})`,
      opts:
        variantCount(variants, counter) > 0
          ? variantsOf(it, variantCount(variants, counter))
          : it.opts,
      rx: rx && it.rx,
      soldOut: !(rx && it.rx) && counter % 7 === 6, // one now and then is sold out (never a prescription item: those are needed for orders)
      hidden: !(rx && it.rx) && counter % 9 === 8, // and one is hidden from the shop
    });
  }
  if (rx && products >= 2 && !out.some((item) => item.products.some((product) => product.rx))) {
    // a store with prescriptions on needs at least one prescription-only product, from this profile or from a pharmacy
    const own = base.flatMap((item) => item.items).find((item) => item.rx);
    const med =
      own ||
      profileById('pharmacy')
        .categories.flatMap((category) => category.items)
        .find((item) => item.rx);
    const last = out[out.length - 1];
    const at = products - 1; // it takes the place of the last product, so it gets that one's variant count
    const count = variantCount(variants, at);
    last.products[last.products.length - 1] = {
      ...med,
      opts: count > 0 ? variantsOf(med, count) : med.opts,
      name: `${med.name} (${tag})`,
      rx: true,
      soldOut: false,
      hidden: false,
    };
  }
  return out.map(({ name, products: ps }) => ({ name, products: ps }));
}
