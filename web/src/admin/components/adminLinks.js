// Sidebar groups: [path, label, icon, end?, description]
export const GROUPS = [
  {
    title: 'Sell',
    links: [
      ['/admin', 'Dashboard', 'chart', true, 'Sales and what needs attention'],
      ['/admin/orders', 'Orders', 'box', false, 'Confirm, ship and track orders'],
      [
        '/admin/couriers',
        'Couriers',
        'truck',
        false,
        'PostEx, TCS and Leopards parcels, returns and cash',
      ],
      [
        '/admin/slots',
        'Time slots',
        'calendar',
        false,
        'Delivery and pickup windows shoppers choose from',
      ],
      ['/admin/whatsapp', 'WhatsApp', 'chat', false, 'Order messages on WhatsApp and your credits'],
      ['/admin/payments', 'Payments', 'cash', false, 'Connect JazzCash: card, wallet and vouchers'],
      ['/admin/menu', 'Menu', 'grid', false, 'Mark dishes available, open or close the kitchen'],
      [
        '/admin/appointments',
        'Appointments',
        'calendar',
        false,
        'The day by person, bookings, who came and cancellations',
      ],
      [
        '/admin/providers',
        'Team and services',
        'users',
        false,
        'Who takes appointments, their hours, and the services you book',
      ],
      ['/admin/products', 'Products', 'tag', false, 'Your catalogue, prices and stock'],
      ['/admin/promotions', 'Promotions', 'tag', false, 'Sales, bundles and codes'],
      ['/admin/categories', 'Categories', 'grid', false, 'Groups shoppers browse by'],
      [
        '/admin/branches',
        'Branches',
        'store',
        false,
        'Your physical stores, their stock and staff',
      ],
      ['/admin/stock', 'Stock', 'box', false, 'Receive, move, count and write off stock'],
      [
        '/admin/warehouses',
        'Warehouses',
        'store',
        false,
        'Where stock is kept before it reaches branches',
      ],
      ['/admin/pos', 'Till', 'bag', false, 'Counter sales, cashiers and takings'],
      ['/admin/fbr', 'FBR', 'percent', false, 'Sales tax invoices sent to FBR'],
      ['/admin/tax', 'Sales tax', 'percent', false, 'Tax rate, registration and tax collected'],
      ['/admin/authority', 'Tax authority', 'percent', false, 'Invoices sent to PRA, SRB or KPRA'],
      [
        '/admin/prescriptions',
        'Prescriptions',
        'check',
        false,
        'Check prescriptions and print the register',
      ],
      ['/admin/reports', 'Reports', 'chart', false, 'Sales, products, payments and stock reports'],
      ['/admin/inbox', 'Messages', 'chat', false, 'Conversations with shoppers'],
      ['/admin/customers', 'Customers', 'users', false, 'People with an account'],
      ['/admin/reviews', 'Reviews', 'star', false, 'What shoppers say about your products'],
      ['/admin/loyalty', 'Loyalty', 'cash', false, 'Points customers earn and spend'],
      [
        '/admin/marketing',
        'Marketing',
        'chart',
        false,
        'Ads on Facebook, Instagram and TikTok, run for you',
      ],
    ],
  },
  {
    title: 'Storefront',
    links: [
      ['/admin/filters', 'Filters', 'filter', false, 'What shoppers can filter by'],
      ['/admin/appearance', 'Appearance', 'palette', false, 'Colours, layout and wording'],
      ['/admin/email', 'Email', 'mail', false, 'Customer emails and design'],
    ],
  },
  {
    title: 'Tools',
    links: [
      [
        '/admin/import',
        'Import',
        'upload',
        false,
        'Add products from an Excel file or another shop',
      ],
      ['/admin/team', 'Team', 'users', false, 'Staff logins and what each person may do'],
      ['/admin/activity', 'Activity', 'clock', false, 'Who changed what, and when'],
      ['/admin/settings', 'Settings', 'sliders', false, 'Delivery and contact'],
      ['/admin/help', 'Help & wiki', 'book', false, 'Guides, how-tos and shortcuts'],
    ],
  },
];

const ALL = GROUPS.flatMap((group) => group.links);
const byPath = Object.fromEntries(
  ALL.map(([to, label, icon, , desc]) => [to, { label, icon, desc }]),
);
export const titleOf = (path) => {
  const key =
    Object.keys(byPath)
      .filter((name) => name !== '/admin' && path.startsWith(name))
      .sort((left, right) => right.length - left.length)[0] || '/admin';
  return { path: key, ...byPath[key] };
};

// What a staff member needs to open each page: a permission, or 'owner' for pages only the owner may open.
// Pages not listed (help) are open to everyone who is signed in. The dashboard shows sales, so it needs the reports permission.
const OWNER = 'owner';
const NEEDS = {
  '/admin': 'reports.view',
  '/admin/orders': 'orders.view',
  '/admin/couriers': 'couriers.view',
  '/admin/payments': OWNER,
  '/admin/products': 'products.view',
  '/admin/promotions': 'promotions.view',
  '/admin/categories': 'categories.view',
  '/admin/branches': 'branches.view',
  '/admin/stock': OWNER,
  '/admin/warehouses': 'branches.view',
  '/admin/pos': OWNER,
  '/admin/fbr': OWNER,
  '/admin/tax': OWNER,
  '/admin/authority': OWNER,
  '/admin/prescriptions': OWNER,
  '/admin/reports': 'reports.view',
  '/admin/inbox': 'messages.view',
  '/admin/customers': 'customers.view',
  '/admin/reviews': 'reviews.view',
  '/admin/loyalty': 'loyalty.view',
  '/admin/slots': 'settings.view',
  '/admin/whatsapp': 'settings.view',
  '/admin/menu': 'products.view',
  '/admin/appointments': 'appointments.view',
  '/admin/providers': 'appointments.view',
  '/admin/marketing': OWNER,
  '/admin/filters': 'filters.view',
  '/admin/appearance': 'appearance.view',
  '/admin/email': 'email.view',
  '/admin/import': 'import.edit',
  '/admin/activity': 'activity.view',
  '/admin/settings': 'settings.view',
  '/admin/team': OWNER,
};
// access = { owner, team, can(permission) } from useAccess()
export const mayOpen = (path, access) => {
  const need = NEEDS[path];
  if (!need) return true;
  return need === OWNER ? access.owner : access.can(need);
};

// Phone tab bar: the four busiest sections; everything else is under "More".
const MAIN_PATHS = ['/admin', '/admin/orders', '/admin/products', '/admin/customers'];
export const mainLinks = (access) =>
  MAIN_PATHS.map((item) => ALL.find((entry) => entry[0] === item))
    .filter((entry) => mayOpen(entry[0], access))
    .map(([to, label, icon, end]) => [to, label, icon, end]);
const MORE_LINKS = ALL.filter((item) => !MAIN_PATHS.includes(item[0]));

// Branches and the till only appear for stores that have them switched on.
const BRANCH_PATH = '/admin/branches';
const POS_PATH = '/admin/pos';
const RX_PATH = '/admin/prescriptions';
const INBOX_PATH = '/admin/inbox';
const FBR_PATH = '/admin/fbr';
const TAX_PATH = '/admin/tax';
const AUTHORITY_PATH = '/admin/authority';
const WAREHOUSES_PATH = '/admin/warehouses';
const STOCK_PATH = '/admin/stock';
const COURIER_PATH = '/admin/couriers';
const PAYMENTS_PATH = '/admin/payments';
const SLOTS_PATH = '/admin/slots';
const WHATSAPP_PATH = '/admin/whatsapp';
const MENU_PATH = '/admin/menu';
const APPOINTMENT_PATHS = ['/admin/appointments', '/admin/providers'];
// f = the store's switches: { restaurant, branches, pos, rx, warehouses, stock, fbr, tax, authority, couriers, payments, slots, whatsapp }
const shown = (line, item) =>
  (item.fbr || line[0] !== FBR_PATH) &&
  (item.authority || line[0] !== AUTHORITY_PATH) &&
  (item.tax || line[0] !== TAX_PATH) &&
  (item.branches || line[0] !== BRANCH_PATH) &&
  (item.pos || line[0] !== POS_PATH) &&
  (item.rx || line[0] !== RX_PATH) &&
  (item.inbox || line[0] !== INBOX_PATH) &&
  (item.couriers || line[0] !== COURIER_PATH) &&
  (item.payments || line[0] !== PAYMENTS_PATH) &&
  (item.slots || line[0] !== SLOTS_PATH) &&
  (item.whatsapp || line[0] !== WHATSAPP_PATH) &&
  (item.restaurant || line[0] !== MENU_PATH) &&
  (item.appointments || !APPOINTMENT_PATHS.includes(line[0])) &&
  (item.warehouses || line[0] !== WAREHOUSES_PATH) &&
  (item.stock || line[0] !== STOCK_PATH);
// Permission areas that belong to a module this store has not switched on are not offered (and not listed for staff).
const MODULE_PAGES = {
  messages: ['/admin/inbox'],
  couriers: ['/admin/couriers'],
  branches: ['/admin/branches', '/admin/warehouses'],
  appointments: ['/admin/appointments'],
};
export const areaEnabled = (area, features) =>
  !MODULE_PAGES[area] || MODULE_PAGES[area].some((page) => shown([page], features));

// The Team page is only listed in the menu while the store has the team switched on (its own page explains it when it is off).
const listed = (link, features, access) =>
  shown(link, features) && mayOpen(link[0], access) && (link[0] !== '/admin/team' || access.team);
export const visibleGroups = (features, access) =>
  GROUPS.map((group) => ({
    ...group,
    links: group.links.filter((link) => listed(link, features, access)),
  })).filter((group) => group.links.length);
export const moreLinks = (features, access) =>
  MORE_LINKS.filter((moreLink) => listed(moreLink, features, access));
// The first page a staff member may open: their landing page when they cannot see the dashboard.
export const firstOpen = (features, access) =>
  visibleGroups(features, access).flatMap((group) => group.links)[0]?.[0] || '/admin/help';

// The sidebar: eight sections. Every page keeps its own address; a section's pages show as tabs above the page.
// [key, label, icon, what it holds, pages]
const SECTIONS = [
  ['home', 'Home', 'home', 'Setup guide, sales and what needs attention', ['/admin']],
  [
    'orders',
    'Orders',
    'box',
    'Confirm, ship and deliver',
    ['/admin/orders', '/admin/couriers', '/admin/slots'],
  ],
  [
    'appointments',
    'Appointments',
    'calendar',
    'Bookings by day, your team and their services',
    ['/admin/appointments', '/admin/providers'],
  ],
  [
    'products',
    'Products',
    'tag',
    'What you sell',
    [
      '/admin/products',
      '/admin/menu',
      '/admin/categories',
      '/admin/promotions',
      '/admin/filters',
      '/admin/import',
    ],
  ],
  [
    'places',
    'Places and stock',
    'store',
    'Branches, warehouses and their stock',
    ['/admin/branches', '/admin/warehouses', '/admin/stock'],
  ],
  [
    'instore',
    'In-store',
    'bag',
    'Till, cashiers and prescriptions',
    ['/admin/pos', '/admin/prescriptions'],
  ],
  [
    'customers',
    'Customers',
    'users',
    'Shoppers, messages and loyalty',
    [
      '/admin/customers',
      '/admin/inbox',
      '/admin/whatsapp',
      '/admin/reviews',
      '/admin/loyalty',
      '/admin/marketing',
    ],
  ],
  [
    'reports',
    'Reports',
    'chart',
    'Sales, stock and the activity log',
    ['/admin/reports', '/admin/activity'],
  ],
  [
    'settings',
    'Settings',
    'sliders',
    'Store, payments, look and team',
    [
      '/admin/settings',
      '/admin/payments',
      '/admin/tax',
      '/admin/fbr',
      '/admin/authority',
      '/admin/appearance',
      '/admin/email',
      '/admin/team',
    ],
  ],
  ['help', 'Help', 'book', 'Guides, how-tos and shortcuts', ['/admin/help']],
];
// Tabs read shorter than menu items.
const TAB_LABEL = {
  '/admin': 'Home',
  '/admin/settings': 'Store and delivery',
  '/admin/tax': 'Sales tax',
  '/admin/help': 'Help',
  '/admin/activity': 'Activity log',
  '/admin/whatsapp': 'WhatsApp',
  '/admin/menu': 'Menu',
  '/admin/appointments': 'Calendar',
  '/admin/providers': 'Team and services',
  '/admin/reports': 'Sales and stock',
};
// Only what this store has switched on and this person may open. A section with nothing left disappears; one page left means no tabs.
export const visibleSections = (features, access) =>
  SECTIONS.map(([key, title, icon, desc, paths]) => ({
    key,
    title,
    icon,
    desc,
    links: paths
      .map((path) => ALL.find((link) => link[0] === path))
      .filter((link) => link && listed(link, features, access))
      .map((link) => ({ to: link[0], label: TAB_LABEL[link[0]] || link[1], icon: link[2] })),
  })).filter((section) => section.links.length);
export const sectionOf = (path, sections) =>
  sections.find((section) =>
    section.links.some((link) =>
      link.to === '/admin' ? path === '/admin' : path === link.to || path.startsWith(`${link.to}/`),
    ),
  );
