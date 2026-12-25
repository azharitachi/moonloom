// Reads and saves the store's look and home page settings.
import { newId } from '../../lib/ids.js';
import { slugify } from '../../lib/slug.js';
import { parseExtra } from '../../lib/options.js';
import { RESERVED_SLUGS } from '../../repos/filterRepo.js';
import * as settings from '../../repos/settingsRepo.js';
import { DEFAULT_CONFIG } from './defaults.js';
import { PRESETS } from './presets.js';
import { sanitizeConfig } from './sanitize.js';

export { PRESETS } from './presets.js';

// Stores that never saved an appearance get the first preset, named after their store_name.
const FALLBACK = PRESETS[0].config;

function parseStored(raw) {
  if (!raw) return sanitizeConfig(FALLBACK);
  try {
    return sanitizeConfig(JSON.parse(raw));
  } catch {
    return sanitizeConfig(DEFAULT_CONFIG);
  }
}

export async function getConfig(db, loaded) {
  const all = loaded || (await settings.getAll(db));
  const config = parseStored(all.site_config);
  if (!all.site_config && all.store_name) config.brand.name = all.store_name;
  return config;
}

export async function saveConfig(db, input) {
  const before = await getConfig(db);
  const config = sanitizeConfig(input);
  await resolveOptionKeys(db, config);
  await settings.setMany(db, {
    site_config: JSON.stringify(config),
    store_name: config.brand.name,
  });
  // keep the built-in Size / Color filters named like the product options
  await db.batch([
    ['UPDATE filters SET label = ? WHERE type = ?', [config.options.option1, 'size']],
    ['UPDATE filters SET label = ? WHERE type = ?', [config.options.option2, 'color']],
  ]);
  await syncOptionFilters(db, config.options.extra, before.options.extra || []);
  return config;
}

// New extra options arrive without a key: make one from the label that no filter or option already uses.
export async function resolveOptionKeys(db, config) {
  const { extra } = config.options;
  const others = (await db.all('SELECT slug FROM filters WHERE type <> ?', ['option'])).map(
    (item) => item.slug,
  );
  const used = new Set([
    ...RESERVED_SLUGS,
    ...others,
    ...extra.map((event) => event.key).filter(Boolean),
  ]);
  for (const event of extra) {
    if (event.key) continue;
    const root = slugify(event.label) || 'option';
    let key = root;
    for (let counter = 2; used.has(key); counter++) key = `${root}-${counter}`;
    used.add(key);
    event.key = key;
  }
}

// Every extra option is also a storefront filter (type "option") so shoppers can narrow by it.
// Removing an option removes its filter and clears its values from the variants.
async function syncOptionFilters(db, extra, previous) {
  const have = new Map(
    (await db.all('SELECT id, slug FROM filters WHERE type = ?', ['option'])).map((item) => [
      item.slug,
      item.id,
    ]),
  );
  const max = await db.first(
    'SELECT CAST(COALESCE(MAX(sort_order), 0) AS INTEGER) AS n FROM filters',
  );
  const statements = [];
  extra.forEach((event, index) => {
    if (have.has(event.key))
      statements.push([
        'UPDATE filters SET label = ? WHERE id = ?',
        [event.label, have.get(event.key)],
      ]);
    else
      statements.push([
        `INSERT INTO filters (id, slug, label, type, display, sort_order, is_active, collapsed) VALUES (?, ?, ?, 'option', 'chips', ?, 1, 0)`,
        [newId(), event.key, event.label, max.n + 1 + index],
      ]);
  });
  const keep = new Set(extra.map((event) => event.key));
  for (const [slug, id] of have)
    if (!keep.has(slug)) statements.push(['DELETE FROM filters WHERE id = ?', [id]]);
  if (statements.length) await db.batch(statements);

  const gone = previous.map((event) => event.key).filter((item) => !keep.has(item));
  if (gone.length) {
    const rows = await db.all("SELECT id, extra FROM product_variants WHERE extra <> '{}'");
    const fix = rows.flatMap((row) => {
      const currentExtra = parseExtra(row.extra);
      if (!gone.some((item) => item in currentExtra)) return [];
      for (const item of gone) delete currentExtra[item];
      return [
        [
          'UPDATE product_variants SET extra = ? WHERE id = ?',
          [JSON.stringify(currentExtra), row.id],
        ],
      ];
    });
    if (fix.length) await db.batch(fix);
  }
}
