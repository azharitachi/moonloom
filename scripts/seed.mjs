// Writes db/seed.sql: the SQL that fills a new database. It only writes the file; applying it is a separate step:
//   npm run db:seed:local | db:seed:remote | db:seed:empty:local | db:seed:empty:remote   (these run this script and apply the file to D1)
//   npm run db:pg:apply                                                                    (writes + applies to Postgres)
//
//   node scripts/seed.mjs [--empty] [--preset=<id>]
//
// Options
//   (none)            demo store: 4 categories, 100 sample products with variants, filters, and the "fashion" look
//   --empty           no products or categories: only the admin account, settings and the built-in filters
//   --preset=<id>     the look and wording of the store. general | fashion | electronics | beauty | luxury
//                     (default: fashion for the demo store, general for --empty)
// Environment variables
//   ADMIN_EMAIL       admin login email      (default admin@moonloom.pk)
//   ADMIN_PASSWORD    admin password         (default ChangeMe123!  - change it after the first login)
//   STORE_NAME        brand and shop name    (default: the preset's own name; scripts/onboard-customer.mjs sets this)
// The file is safe to apply twice: existing rows are kept ("ON CONFLICT DO NOTHING"). Works for D1 and Postgres.
import { writeFileSync } from 'node:fs';
import { hashPassword } from '../api/shared/lib/password.js';
import { PRESETS } from '../api/shared/services/siteConfig/presets.js';
import { helpIfAsked } from './lib/help.mjs';

helpIfAsked(import.meta.url);

// node scripts/seed.mjs                      -> demo sleepwear store
// node scripts/seed.mjs --empty --preset=electronics  -> empty store (admin + settings only), electronics look
const empty = process.argv.includes('--empty');
const presetId =
  (process.argv.find((item) => item.startsWith('--preset=')) || '').split('=')[1] ||
  (empty ? 'general' : 'fashion');
const preset = PRESETS.find((currentPreset) => currentPreset.id === presetId);
if (!preset)
  throw new Error(
    `Unknown preset "${presetId}". Use: ${PRESETS.map((currentPreset) => currentPreset.id).join(', ')}`,
  );

if (process.env.STORE_NAME)
  preset.config.brand = { ...preset.config.brand, name: process.env.STORE_NAME }; // used by scripts/onboard-customer.mjs
const email = process.env.ADMIN_EMAIL || 'admin@moonloom.pk';
const password = process.env.ADMIN_PASSWORD || 'ChangeMe123!';
const callback = (text) => (text == null ? 'NULL' : `'${String(text).replace(/'/g, "''")}'`);
const now = new Date().toISOString();
const out = [];

out.push(
  `INSERT INTO users (id, name, email, phone, password_hash, role, created_at) VALUES (` +
    `'admin-1', 'Store Admin', ${callback(email)}, NULL, ${callback(await hashPassword(password))}, 'admin', ${callback(now)}) ON CONFLICT DO NOTHING;`,
);

const categories = [
  ['nightwear', 'Nightwear'],
  ['loungewear', 'Loungewear'],
  ['robes', 'Robes & Wraps'],
  ['sleep-extras', 'Sleep Extras'],
];
categories.forEach(([slug, name], index) =>
  out.push(
    `INSERT INTO categories (id, name, slug, image_url, sort_order, is_active) VALUES (` +
      `'cat-${slug}', ${callback(name)}, ${callback(slug)}, ${callback(`https://picsum.photos/seed/${slug}/600/600`)}, ${index}, 1) ON CONFLICT DO NOTHING;`,
  ),
);

// ---- 100 demo products, 10 variants (size x colour) each = 1000 catalogue entries ----
// Deterministic (seeded), so every run produces the same store.
let seed = 20260101;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const slugOf = (label) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const ADJ = [
  'Cloud',
  'Moonlit',
  'Velvet',
  'Willow',
  'Amber',
  'Coral',
  'Meadow',
  'Harbor',
  'Juniper',
  'Pebble',
  'Starlight',
  'Dreamer',
  'Hearth',
  'Sunday',
  'Lavender',
  'Honey',
  'Ivory',
  'Olive',
  'Misty',
  'Cedar',
  'Breeze',
  'Opal',
  'Saffron',
  'Linen',
  'Twilight',
  'Maple',
  'Pearl',
  'Orchid',
  'Slate',
  'Sage',
];
const KINDS = {
  nightwear: {
    count: 36,
    material: ['cotton', 'satin', 'jersey', 'silk'],
    nouns: [
      ['Pajama Set', 'pajama-set', 2400, 4200],
      ['Nightdress', 'nightdress', 2200, 3800],
      ['Sleep Shirt', 'nightdress', 1800, 2900],
      ['Short Set', 'pajama-set', 2000, 3200],
    ],
    desc: 'Made for deep, comfortable sleep.',
  },
  loungewear: {
    count: 30,
    material: ['cotton', 'fleece', 'jersey', 'waffle'],
    nouns: [
      ['Jogger', 'lounge-wear', 1900, 2800],
      ['Hoodie', 'lounge-wear', 2800, 4200],
      ['Lounge Set', 'lounge-wear', 3400, 5200],
      ['Cardigan', 'lounge-wear', 3000, 4600],
    ],
    desc: 'Easy, soft pieces for slow days at home.',
  },
  robes: {
    count: 16,
    material: ['silk', 'satin', 'waffle', 'cotton'],
    nouns: [
      ['Robe', 'robe', 3800, 6200],
      ['Wrap Robe', 'robe', 3600, 5600],
      ['Kimono', 'robe', 3200, 4800],
    ],
    desc: 'A wrap-around layer for before and after sleep.',
  },
  'sleep-extras': {
    count: 18,
    material: ['satin', 'velvet', 'fleece', 'silk'],
    nouns: [
      ['Sleep Mask', 'accessory', 450, 900],
      ['Scrunchie Set', 'accessory', 400, 800],
      ['Night Socks', 'accessory', 600, 1000],
      ['Pillowcase', 'accessory', 1200, 2200],
      ['Headband', 'accessory', 350, 700],
    ],
    desc: 'Small extras that make nights better.',
  },
};
const catalog = [];
const used = new Set();
for (const [cat, value] of Object.entries(KINDS)) {
  for (let counter = 0; counter < value.count; counter++) {
    const [noun, type, lo, hi] = value.nouns[counter % value.nouns.length];
    let name = `${ADJ[(counter * 7 + catalog.length) % ADJ.length]} ${noun}`;
    for (let currentCounter = 2; used.has(name); currentCounter++)
      name = `${ADJ[(counter * 7 + catalog.length + currentCounter) % ADJ.length]} ${noun}`;
    used.add(name);
    const price = Math.round((lo + rnd() * (hi - lo)) / 50) * 50;
    const compare = rnd() < 0.3 ? Math.round((price * (1.15 + rnd() * 0.25)) / 50) * 50 : null;
    catalog.push({
      name,
      cat,
      price,
      compare,
      type,
      material: value.material[counter % value.material.length],
      desc: `${name}: ${value.desc}`,
    });
  }
}

const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const COLORS = ['Midnight', 'Sand', 'Rose', 'Sage', 'Slate'];
const day = 86400000;

catalog.forEach((item, index) => {
  const id = `prod-${index + 1}`;
  const slug = slugOf(item.name);
  const images = [1, 2].map((entry) => `https://picsum.photos/seed/${slug}-${entry}/700/900`);
  const created = new Date(
    Date.now() - Math.floor((index * (90 * day)) / catalog.length),
  ).toISOString();
  out.push(
    `INSERT INTO products (id, category_id, name, slug, description, price, compare_at_price, images, is_active, is_featured, created_at) VALUES (` +
      `${callback(id)}, 'cat-${item.cat}', ${callback(item.name)}, ${callback(slug)}, ${callback(item.desc)}, ${item.price}, ${item.compare ?? 'NULL'}, ${callback(JSON.stringify(images))}, 1, ${index % 7 === 0 ? 1 : 0}, ${callback(created)}) ON CONFLICT DO NOTHING;`,
  );
  item.id = id;
  // 10 variants: clothes = 5 sizes x 2 colours, accessories = 2 sizes x 5 colours
  const accessory = item.cat === 'sleep-extras';
  const sizes = accessory ? ['Regular', 'Large'] : SIZES;
  const colors = accessory ? COLORS : [COLORS[index % 5], COLORS[(index + 2) % 5]];
  for (const color of colors) {
    for (const [si, size] of sizes.entries()) {
      // demo: the biggest sizes cost a little more (variants can have their own price)
      const vprice = accessory
        ? size === 'Large'
          ? item.price + 300
          : 'NULL'
        : si >= 3
          ? item.price + Math.round((item.price * 0.08) / 50) * 50
          : 'NULL';
      const stock = rnd() < 0.1 ? 0 : 3 + Math.floor(rnd() * 25);
      out.push(
        `INSERT INTO product_variants (id, product_id, size, color, sku, stock, price) VALUES (` +
          `${callback(`${id}-${color}-${size}`)}, ${callback(id)}, ${callback(size)}, ${callback(color)}, ${callback(`ML-${index + 1}-${color.slice(0, 3).toUpperCase()}${size.replace(/\s/g, '').slice(0, 2).toUpperCase()}`)}, ${stock}, ${vprice}) ON CONFLICT DO NOTHING;`,
      );
    }
  }
});

// --- Storefront filters (admin can change all of this later) -----------------
const filterRows = [
  ['f-category', 'category', 'Category', 'category', 'chips'],
  ['f-price', 'price', 'Price', 'price', 'range'],
  ['f-size', 'size', preset.config.options.option1, 'size', 'chips'],
  ['f-color', 'color', preset.config.options.option2, 'color', 'swatches'],
  ['f-brand', 'brand', 'Brand', 'custom', 'list'],
  ['f-material', 'material', 'Material', 'custom', 'chips'],
  ['f-type', 'type', 'Type', 'custom', 'chips'],
];
filterRows.forEach(([id, slug, label, type, display], index) =>
  out.push(
    `INSERT INTO filters (id, slug, label, type, display, sort_order, is_active, collapsed) VALUES (` +
      `${callback(id)}, ${callback(slug)}, ${callback(label)}, ${callback(type)}, ${callback(display)}, ${index + 1}, 1, ${index >= 5 ? 1 : 0}) ON CONFLICT DO NOTHING;`,
  ),
);

const filterValues = {
  'f-size': [['XS'], ['S'], ['M'], ['L'], ['XL'], ['XXL'], ['Regular'], ['Large'], ['One Size']],
  'f-color': [
    ['Midnight', '#1f2347'],
    ['Sand', '#d8c3a5'],
    ['Rose', '#e29aa9'],
    ['Sage', '#a3b59b'],
    ['Slate', '#6b7683'],
  ],
  'f-brand': [['Moonloom Originals'], ['Nidra'], ['Softly']],
  'f-material': [['Cotton'], ['Satin'], ['Silk'], ['Jersey'], ['Fleece'], ['Velvet'], ['Waffle']],
  'f-type': [['Pajama Set'], ['Nightdress'], ['Robe'], ['Lounge Wear'], ['Accessory']],
};
for (const [fid, vals] of Object.entries(filterValues)) {
  vals.forEach(([label, swatch], index) =>
    out.push(
      `INSERT INTO filter_values (id, filter_id, label, slug, swatch, sort_order) VALUES (` +
        `${callback(`${fid}-${slugOf(label)}`)}, ${callback(fid)}, ${callback(label)}, ${callback(slugOf(label))}, ${callback(swatch)}, ${index}) ON CONFLICT DO NOTHING;`,
    ),
  );
}

// brand / material / type for each sample product
const brands = ['moonloom-originals', 'nidra', 'softly'];
catalog.forEach((item, index) => {
  for (const vid of [
    `f-brand-${brands[index % 3]}`,
    `f-material-${item.material}`,
    `f-type-${item.type}`,
  ]) {
    out.push(
      `INSERT INTO product_filter_values (product_id, value_id) VALUES (${callback(item.id)}, ${callback(vid)}) ON CONFLICT DO NOTHING;`,
    );
  }
});

for (const [key, value] of Object.entries({
  store_name: preset.config.brand.name,
  shipping_fee: '250',
  free_shipping_over: '5000',
  whatsapp: '',
  site_config: JSON.stringify(preset.config),
})) {
  out.push(
    `INSERT INTO settings (key, value) VALUES (${callback(key)}, ${callback(value)}) ON CONFLICT DO NOTHING;`,
  );
}

const keep = (line) =>
  line.includes('INTO users') ||
  line.includes('INTO settings') ||
  /INTO filters .*'f-(category|price|size|color)'/.test(line);
const lines = empty ? out.filter(keep) : out;
writeFileSync(new URL('../db/seed.sql', import.meta.url), `${lines.join('\n')}\n`);
console.log(
  `db/seed.sql written (${empty ? 'empty store' : 'demo data'}, look: ${preset.id}). Admin login: ${email} / ${password}`,
);
