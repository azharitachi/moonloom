// The store types the generator knows. To add one: write a file here like fashion.mjs and list it below. Nothing else changes.
import fashion from './fashion.mjs';
import electronics from './electronics.mjs';
import beauty from './beauty.mjs';
import luxury from './luxury.mjs';
import home from './home.mjs';
import kids from './kids.mjs';
import sports from './sports.mjs';
import grocery from './grocery.mjs';
import general from './general.mjs';
import pharmacy from './pharmacy.mjs';

export const PROFILES = [
  fashion,
  electronics,
  beauty,
  luxury,
  home,
  kids,
  sports,
  grocery,
  pharmacy,
  general,
];
export const profileById = (id) => PROFILES.find((profile) => profile.id === id) || null;

// Which profile suits a store: the one named for its look (preset), else a pharmacy when prescriptions are on, else general.
export function pickProfile(preset, rxOn) {
  const byLook = PROFILES.find(
    (profile) => profile.presets.includes(preset) && profile.id !== 'general',
  );
  if (byLook) return byLook;
  if (rxOn) return pharmacy;
  return general;
}

// A catalogue must be well formed: this is what the unit test checks for every profile.
export function checkProfile(item) {
  const problems = [];
  if (!item.id || !item.label) problems.push('needs an id and label');
  if (item.categories.length < 3) problems.push('needs at least 3 categories');
  const names = new Set();
  for (const category of item.categories) {
    if (category.items.length < 3) problems.push(`${category.name}: needs at least 3 products`);
    for (const entry of category.items) {
      if (names.has(entry.name)) problems.push(`${entry.name}: listed twice`);
      names.add(entry.name);
      if (!(entry.price > 0) || !(entry.cost > 0) || entry.cost > entry.price)
        problems.push(`${entry.name}: price/cost`);
      if (!entry.opts.length || entry.opts.some((opt) => opt.length !== 2 || !opt[0] || !opt[1]))
        problems.push(`${entry.name}: options`);
      if (new Set(entry.opts.map((opt) => opt.join('|'))).size !== entry.opts.length)
        problems.push(`${entry.name}: duplicate option pair`);
      if (entry.rx && item.id !== 'pharmacy')
        problems.push(`${entry.name}: only a pharmacy sells prescription items`);
    }
  }
  if (!item.filter?.label || item.filter.values.length < 2) problems.push('needs a filter');
  if (!item.promos?.length) problems.push('needs promotion names');
  return problems;
}
