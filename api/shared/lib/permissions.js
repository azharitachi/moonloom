import { extraSignature } from './options.js';

// What a staff member can be allowed to do in the admin. The owner (role "admin") can do everything; staff can do only what is ticked.
// A permission is "<area>.<action>". Anything not listed here (team, payments, tax, till, prescriptions, clearing data) is for the owner only.

export const AREAS = [
  { key: 'orders', label: 'Orders', actions: ['view', 'edit', 'delete'] },
  {
    key: 'products',
    label: 'Products',
    actions: [
      'view',
      'add',
      'edit_details',
      'edit_prices',
      'edit_variants',
      'edit_stock',
      'delete',
    ],
  },
  { key: 'categories', label: 'Categories', actions: ['view', 'edit', 'delete'] },
  { key: 'promotions', label: 'Promotions', actions: ['view', 'edit', 'delete'] },
  { key: 'appointments', label: 'Appointments', actions: ['view', 'edit', 'delete'] },
  { key: 'customers', label: 'Customers', actions: ['view'] },
  { key: 'reviews', label: 'Reviews', actions: ['view', 'edit', 'delete'] },
  { key: 'messages', label: 'Messages', actions: ['view', 'edit'] },
  { key: 'branches', label: 'Branches and warehouses', actions: ['view', 'edit', 'delete'] },
  { key: 'filters', label: 'Filters', actions: ['view', 'edit', 'delete'] },
  { key: 'couriers', label: 'Couriers', actions: ['view', 'edit'] },
  { key: 'loyalty', label: 'Loyalty', actions: ['view', 'edit'] },
  { key: 'reports', label: 'Reports and dashboard', actions: ['view'] },
  { key: 'appearance', label: 'Appearance', actions: ['view', 'edit'] },
  { key: 'email', label: 'Email', actions: ['view', 'edit'] },
  { key: 'import', label: 'Import and move', actions: ['edit'] },
  { key: 'activity', label: 'Activity', actions: ['view'] },
  { key: 'settings', label: 'Settings', actions: ['view', 'edit'] },
];

export const ACTION_LABELS = {
  view: 'View',
  add: 'Add new',
  edit: 'Edit',
  edit_details: 'Edit details',
  edit_prices: 'Update prices',
  edit_variants: 'Add and change variants',
  edit_stock: 'Change stock',
  delete: 'Delete',
};

export const ALL = AREAS.flatMap((area) => area.actions.map((action) => `${area.key}.${action}`));
const KNOWN = new Set(ALL);

// Keeps only real permissions, and makes sure a person who may change something can also see it.
export function clean(list) {
  const have = new Set((Array.isArray(list) ? list : []).filter((item) => KNOWN.has(item)));
  for (const area of AREAS) {
    const any = area.actions.some(
      (action) => action !== 'view' && have.has(`${area.key}.${action}`),
    );
    if (any && area.actions.includes('view')) have.add(`${area.key}.view`);
  }
  return ALL.filter((item) => have.has(item));
}

// Which admin path belongs to which area. A path that is not here is for the owner only.
const AREA_OF = {
  orders: 'orders',
  products: 'products',
  categories: 'categories',
  discounts: 'promotions',
  customers: 'customers',
  appointments: 'appointments',
  reviews: 'reviews',
  inbox: 'messages',
  branches: 'branches',
  warehouses: 'branches',
  filters: 'filters',
  couriers: 'couriers',
  loyalty: 'loyalty',
  slots: 'settings',
  reports: 'reports',
  dashboard: 'reports',
  appearance: 'appearance',
  email: 'email',
  import: 'import',
  migrate: 'import',
  activity: 'activity',
  settings: 'settings',
};
// Open to every signed-in staff member: the plan numbers every page shows.
const OPEN = new Set(['subscription', 'limits', 'access']);

// Pages read lists that belong to another area (the order page lists branches and couriers, a product form lists categories).
// Reading those is allowed to whoever needs them; changing them is not. Couriers are also moved by whoever edits orders.
const ALSO_READ = {
  categories: ['products.view', 'promotions.view'],
  filters: ['products.view'],
  branches: ['orders.view'],
  couriers: ['orders.view'],
  products: ['promotions.view'],
};
const ALSO_EDIT = { couriers: ['orders.edit'] };

const ACTION_OF = {
  GET: 'view',
  HEAD: 'view',
  POST: 'edit',
  PUT: 'edit',
  PATCH: 'edit',
  DELETE: 'delete',
};

// "/api/admin/products/abc" + PUT -> the permissions that are needed ("any one of" this list), or null when only the owner may.
// Product saves are checked again, field by field, once the new values are known (see productChanges).
export function needed(method, path) {
  const parts = path
    .replace(/^\/api\/admin\/?/, '')
    .split('/')
    .filter(Boolean);
  const head = parts[0] || '';
  if (OPEN.has(head) && method === 'GET') return [];
  // uploading a picture belongs to whatever the person is editing
  if (head === 'uploads')
    return [
      'products.edit_details',
      'categories.edit',
      'appearance.edit',
      'email.edit',
      'settings.edit',
    ];
  const area = AREA_OF[head];
  if (!area) return null;
  const action = ACTION_OF[method] || 'edit';
  if (area === 'products') {
    if (parts[1] === 'prices')
      return method === 'GET' ? ['products.view'] : ['products.edit_prices'];
    if (method === 'POST' && parts.length === 1) return ['products.add'];
    if (method === 'GET') return ['products.view', ...ALSO_READ.products];
    if (method === 'DELETE') return ['products.delete'];
    if (parts[2] === 'expiry' || parts[2] === 'notify') return ['products.edit_details'];
    return [
      'products.edit_details',
      'products.edit_prices',
      'products.edit_variants',
      'products.edit_stock',
    ];
  }
  const own = `${area}.${area === 'import' ? 'edit' : action}`;
  if (action === 'view') return [own, ...(ALSO_READ[head] || [])];
  return [own, ...(action === 'edit' ? ALSO_EDIT[head] || [] : [])];
}

const isStandard = (variant) =>
  variant && variant.size === 'Standard' && variant.color === 'Standard';
const launchOf = (launch) =>
  launch
    ? {
        at: launch.launch_at || null,
        tba: Number(launch.price_tba) || 0,
        teaser: Number(launch.teaser ?? 1),
      }
    : null;

// What a product save changes, from the saved product and the parsed new values.
// Returns the permissions the save needs: "edit_details" for names, pictures and so on, "edit_prices" for any price,
// "edit_variants" for adding, removing or renaming a variant, "edit_stock" for stock counts.
export function productChanges(before, after) {
  const need = new Set();
  const same = (left, right) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
  const priceOf = (value) => (value == null ? null : Number(value));
  if (
    priceOf(before.price) !== priceOf(after.price) ||
    priceOf(before.compare_at_price) !== priceOf(after.compare_at_price) ||
    priceOf(before.cost_price) !== priceOf(after.cost_price)
  )
    need.add('products.edit_prices');
  const detail = [
    before.name !== after.name,
    (before.description || null) !== (after.description || null),
    before.category_id !== after.category_id,
    !!before.is_active !== !!after.is_active,
    !!before.is_featured !== !!after.is_featured,
    !same(before.images, after.images),
    (before.video_url || '') !== (after.video_url || ''),
    !same([...(before.value_ids || [])].sort(), [...(after.value_ids || [])].sort()),
    after.tax_rate !== undefined && priceOf(before.tax_rate) !== priceOf(after.tax_rate),
    after.rx_required !== undefined && !!before.rx_required !== !!after.rx_required,
    !same(launchOf(before.launch), launchOf(after.launch)),
  ];
  if (detail.some(Boolean)) need.add('products.edit_details');
  const old = new Map((before.variants || []).map((item) => [item.id, item]));
  const next = after.variants || [];
  const kept = new Set(next.map((item) => item.id).filter(Boolean));
  const fresh = next.filter((item) => !item.id || !old.has(item.id));
  const removed = [...old.keys()].filter((id) => !kept.has(id));
  // a plain product has one "Standard" variant that is saved without its id: that is not a new variant
  const plain =
    fresh.length === 1 &&
    removed.length === 1 &&
    isStandard(fresh[0]) &&
    isStandard(old.get(removed[0]));
  if (!plain && (fresh.length || removed.length)) {
    need.add('products.edit_variants');
    if (fresh.some((item) => Number(item.stock) > 0)) need.add('products.edit_stock');
  }
  for (const item of next) {
    const prev = item.id && old.get(item.id);
    if (!prev) continue;
    if (
      priceOf(prev.price) !== priceOf(item.price) ||
      priceOf(prev.cost_price) !== priceOf(item.cost_price)
    )
      need.add('products.edit_prices');
    if (Number(prev.stock) !== Number(item.stock)) need.add('products.edit_stock');
    if (
      prev.size !== item.size ||
      prev.color !== item.color ||
      (prev.sku || null) !== (item.sku || null) ||
      (item.barcode !== undefined && (prev.barcode || null) !== (item.barcode || null)) ||
      extraSignature(prev.extra) !== extraSignature(item.extra)
    )
      need.add('products.edit_variants');
  }
  return [...need];
}
// "You are not allowed to: update prices, change stock." for the permissions a save needed but the person lacks.
export const deniedMessage = (missing) =>
  `You do not have permission to ${missing
    .map((item) => (ACTION_LABELS[item.split('.')[1]] || item).toLowerCase())
    .join(' or ')}.`;
