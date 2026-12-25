// One list of keyboard shortcuts, used by the key handler, the command palette and the guide.
// Only Alt / Ctrl (Cmd on Mac) combinations are used, so typing in a field can never trigger one by accident.
const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
export const MOD = mac ? '⌘' : 'Ctrl';
export const ALT = mac ? '⌥' : 'Alt';

// [letter, path, label]  ->  Alt + letter
export const NAV = [
  ['d', '/admin', 'Dashboard'],
  ['o', '/admin/orders', 'Orders'],
  ['p', '/admin/products', 'Products'],
  ['r', '/admin/promotions', 'Promotions'],
  ['c', '/admin/categories', 'Categories'],
  ['u', '/admin/customers', 'Customers'],
  ['f', '/admin/filters', 'Filters'],
  ['a', '/admin/appearance', 'Appearance'],
  ['e', '/admin/email', 'Email'],
  ['i', '/admin/import', 'Import'],
  ['s', '/admin/settings', 'Settings'],
  ['w', '/admin/help', 'Help & wiki'],
];
export const navKey = (path) => NAV.find((item) => item[1] === path)?.[0];

export const GUIDE = [
  {
    title: 'Jump anywhere',
    note: 'The fastest way around: no clicking, no tabbing.',
    rows: [
      [[MOD, 'K'], 'Command palette. Type a page, product, customer or order, then Enter'],
      [[ALT, '/'], 'Jump to the search box of the page you are on'],
      [[ALT, 'H'], 'Help for the page you are on (opens beside your work)'],
      [[MOD, '/'], 'Open this guide'],
      ...NAV.map(([key, , label]) => [[ALT, key.toUpperCase()], `Go to ${label}`]),
    ],
  },
  {
    title: 'Creating and saving',
    rows: [
      [[ALT, 'N'], 'New (product, promotion, category...) on the page you are on'],
      [[MOD, 'S'], 'Save the form or panel that is open'],
      [[MOD, 'Shift', 'S'], 'Save and start the next one (new product form)'],
      [['Esc'], 'Close a panel or dialog'],
    ],
  },
  {
    title: 'Filling in forms',
    note: 'Enter moves to the next field, like a spreadsheet. On the last field it saves.',
    rows: [
      [['Enter'], 'Next field (in a text box, it adds a new line)'],
      [['Tab'], 'Next field / Shift + Tab goes back'],
      [['↑', '↓'], 'On a dropdown: move through the choices. Type a letter to jump. Enter picks'],
      [['Space'], 'Switch on / off, press a button'],
      [['←', '→'], 'Segmented choices (for example Percent / Rs. off)'],
    ],
  },
  {
    title: 'Products and variants',
    rows: [
      [[ALT, 'V'], 'Add a variant and jump into it'],
      [['Enter'], 'On the last field of the last variant: add another variant'],
    ],
  },
  {
    title: 'Lists',
    rows: [
      [['↑', '↓'], 'Move between rows (when a row is selected)'],
      [['Enter'], 'Open the selected row'],
      [
        [ALT, '1-6'],
        'On an open order: pending, confirmed, shipped, delivered, cancelled, returned',
      ],
    ],
  },
];
