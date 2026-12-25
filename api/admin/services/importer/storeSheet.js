// Reads the store and home page sheets of the import file.
import { PRESETS, getConfig } from '../../../shared/services/siteConfig/index.js';
import { setIn } from './setIn.js';
import { int, norm, str } from './cells.js';

// key in the "Store" sheet -> where it lands in the look config
const LOOK = {
  store_name: ['brand', 'name'],
  brand_name: ['brand', 'name'],
  tagline: ['brand', 'tagline'],
  mark: ['brand', 'mark'],
  logo_url: ['brand', 'logo_url'],
  primary: ['theme', 'primary'],
  accent: ['theme', 'accent'],
  background: ['theme', 'background'],
  text: ['theme', 'text'],
  font: ['theme', 'font'],
  radius: ['theme', 'radius'],
  button_shape: ['theme', 'button_shape'],
  announcement: ['announcement'],
  layout: ['layout'],
  hero_kicker: ['hero', 'kicker'],
  hero_title: ['hero', 'title'],
  hero_text: ['hero', 'text'],
  hero_image: ['hero', 'image_url'],
  hero_button_text: ['hero', 'primary_cta', 'label'],
  hero_button_link: ['hero', 'primary_cta', 'link'],
  header_layout: ['header', 'layout'],
  header_style: ['header', 'style'],
  card_style: ['cards', 'style'],
  card_ratio: ['cards', 'ratio'],
  listing_style: ['listing', 'style'],
  listing_header: ['listing', 'header'],
  filter_position: ['filter_ui', 'position'],
  filter_style: ['filter_ui', 'style'],
  filter_density: ['filter_ui', 'density'],
  option1_label: ['options', 'option1'],
  option2_label: ['options', 'option2'],
  currency_symbol: ['currency', 'symbol'],
  currency_position: ['currency', 'position'],
  search_placeholder: ['wording', 'search_placeholder'],
  footer_about: ['footer', 'about'],
  email: ['footer', 'email'],
  phone: ['footer', 'phone'],
  address: ['footer', 'address'],
  hours: ['footer', 'hours'],
  footer_style: ['footer', 'style'],
};
const SETTINGS = ['shipping_fee', 'free_shipping_over', 'whatsapp'];

// Reads the "Store" sheet (Key | Value rows). Returns the settings to save and the new look config (or null).
export async function readStoreSheet(db, rows, warnings, errors) {
  if (!rows?.length) return { settings: {}, config: null };
  const kv = new Map();
  for (const row of rows) {
    const text = norm(row.key).replace(/\s+/g, '_');
    if (text) kv.set(text, row.value);
  }
  const settings = {};
  for (const setting of SETTINGS) {
    if (!kv.has(setting) || str(kv.get(setting)) === '') continue;
    if (setting === 'whatsapp') {
      settings[setting] = str(kv.get(setting));
      continue;
    }
    const currentInt = int(kv.get(setting));
    if (currentInt == null || Number.isNaN(currentInt) || currentInt < 0)
      errors.push({ sheet: 'Store', message: `${setting} must be a whole number` });
    else settings[setting] = currentInt;
  }

  let config = null;
  const lookKeys = [...kv.keys()].filter(
    (item) => item in LOOK || item === 'template' || item === 'extra_options',
  );
  if (lookKeys.length) {
    const templateId = norm(kv.get('template'));
    const preset = templateId && PRESETS.find((currentPreset) => currentPreset.id === templateId);
    if (templateId && !preset)
      errors.push({
        sheet: 'Store',
        message: `Unknown template "${templateId}". Use: ${PRESETS.map((currentPreset) => currentPreset.id).join(', ')}`,
      });
    const current = await getConfig(db);
    config = structuredClone(preset ? preset.config : current);
    // a template changes the look, never the extra product options the seller has already added
    config.options = { ...config.options, extra: current.options.extra || [] };
    for (const lookKey of lookKeys) {
      if (lookKey === 'extra_options') {
        // "Material, Style": more product options besides the two standard ones. Existing ones keep their key; others are never removed here.
        const have = config.options.extra;
        for (const label of str(kv.get(lookKey))
          .split(/[,;]/)
          .map((part) => part.trim())
          .filter(Boolean))
          if (!have.some((item) => item.label.toLowerCase() === label.toLowerCase()))
            have.push({ key: '', label: label.slice(0, 20) });
        continue;
      }
      if (lookKey === 'template' || str(kv.get(lookKey)) === '') continue;
      config = setIn(config, LOOK[lookKey], str(kv.get(lookKey)));
    }
  }
  for (const item of kv.keys())
    if (
      !(item in LOOK) &&
      !SETTINGS.includes(item) &&
      item !== 'template' &&
      item !== 'extra_options'
    )
      warnings.push({ sheet: 'Store', message: `Unknown setting "${item}" was ignored` });
  return { settings, config };
}

// Optional "HomeRows" sheet replaces the home page rows.
export function readHomeRows(rows, config, errors) {
  if (!rows?.length || !config) return config;
  const TYPES = ['categories', 'rail', 'perks'];
  const sections = [];
  for (const row of rows) {
    const type = norm(row.type);
    if (!TYPES.includes(type)) {
      errors.push({
        sheet: 'HomeRows',
        row: row.__row,
        message: `type must be one of ${TYPES.join(', ')}`,
      });
      continue;
    }
    sections.push({
      id: `s${sections.length + 1}`,
      type,
      enabled: true,
      title: str(row.title),
      source: str(row.source) || 'newest',
    });
  }
  return { ...config, sections };
}
