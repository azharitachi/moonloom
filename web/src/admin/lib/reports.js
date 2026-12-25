// Dates, report list and CSV helpers for the Reports page.
const pad = (number) => String(number).padStart(2, '0');
const isoDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; // the shop owner's own calendar day
const addDays = (data, number) => {
  const date = new Date(data);
  date.setDate(date.getDate() + number);
  return date;
};

export const PRESETS = [
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['7d', 'Last 7 days'],
  ['30d', 'Last 30 days'],
  ['month', 'This month'],
  ['lastmonth', 'Last month'],
  ['year', 'This year'],
  ['custom', 'Custom'],
];
export function presetRange(id, now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (id) {
    case 'yesterday':
      return { from: isoDay(addDays(date, -1)), to: isoDay(addDays(date, -1)) };
    case '7d':
      return { from: isoDay(addDays(date, -6)), to: isoDay(date) };
    case '30d':
      return { from: isoDay(addDays(date, -29)), to: isoDay(date) };
    case 'month':
      return { from: isoDay(new Date(date.getFullYear(), date.getMonth(), 1)), to: isoDay(date) };
    case 'lastmonth':
      return {
        from: isoDay(new Date(date.getFullYear(), date.getMonth() - 1, 1)),
        to: isoDay(new Date(date.getFullYear(), date.getMonth(), 0)),
      };
    case 'year':
      return { from: isoDay(new Date(date.getFullYear(), 0, 1)), to: isoDay(date) };
    default:
      return { from: isoDay(date), to: isoDay(date) };
  }
}

// [id, label, what it answers, needs]  needs: 'branches' | 'pos' | 'stock' | 'warehouses' | undefined
export const REPORTS = [
  ['summary', 'Sales summary', 'Sales, refunds, profit and the trend over time'],
  ['when', 'When you sell', 'Your busiest days and hours of the week'],
  ['products', 'Products', 'What sold, how many, and what it earned'],
  ['categories', 'Categories', 'Sales by group of products'],
  ['payments', 'Payments', 'Sales by payment method and by online or counter'],
  ['discounts', 'Discounts', 'Codes and promotions, and what they cost'],
  ['tax', 'Sales tax', 'Tax collected, by day', 'tax'],
  ['returns', 'Returns & refunds', 'Money paid back, and why'],
  ['customers', 'Customers', 'Who buys most, and who comes back'],
  ['newreturning', 'New vs returning', 'How many buyers are new and how many keep coming back'],
  ['locations', 'Cities', 'Where online orders go'],
  ['branches', 'Branches', 'Sales per branch', 'branches'],
  ['cashiers', 'Cashiers', 'Counter sales per cashier', 'pos'],
  ['shifts', 'Cash drawer', 'Counted cash against what the till expected, per shift', 'pos'],
  ['stock', 'Stock', 'What is on the shelf and what it is worth'],
  ['expiry', 'Expiry risk', 'Stock close to its date, and what it is worth', 'stock'],
  ['writeoffs', 'Write-offs', 'Stock lost to damage, expiry or theft, in money', 'stock'],
  ['transfers', 'Transfers', 'Stock moving between warehouses and branches', 'warehouses'],
];

// The picker groups the reports by the question they answer.
export const REPORT_GROUPS = [
  [
    'Sales',
    ['summary', 'when', 'products', 'categories', 'payments', 'discounts', 'tax', 'returns'],
  ],
  ['Customers', ['customers', 'newreturning', 'locations']],
  ['Counter and branches', ['branches', 'cashiers', 'shifts']],
  ['Stock', ['stock', 'expiry', 'writeoffs', 'transfers']],
];

const cell = (item) => {
  const text = String(item ?? '');
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export function downloadCsv(name, head, rows) {
  const text = [head, ...rows].map((item) => item.map(cell).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' }));
  const element = document.createElement('a');
  element.href = url;
  element.download = name;
  document.body.appendChild(element);
  element.click();
  element.remove();
  URL.revokeObjectURL(url);
}
export const pct = (value) => (value === null || value === undefined ? '—' : `${value}%`);
export const delta = (cur, prev) => (prev ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);

// "Also worth a look" under a report: the reports that usually answer the next question.
export const RELATED = {
  summary: ['when', 'products', 'payments'],
  when: ['summary', 'cashiers', 'products'],
  products: ['categories', 'discounts', 'stock'],
  categories: ['products', 'summary'],
  payments: ['summary', 'discounts', 'shifts'],
  discounts: ['summary', 'products'],
  returns: ['products', 'customers'],
  customers: ['newreturning', 'locations'],
  newreturning: ['customers', 'discounts'],
  locations: ['customers', 'summary'],
  branches: ['cashiers', 'stock'],
  cashiers: ['shifts', 'when'],
  shifts: ['cashiers', 'payments'],
  stock: ['expiry', 'writeoffs', 'transfers'],
  expiry: ['writeoffs', 'stock'],
  writeoffs: ['expiry', 'stock'],
  transfers: ['stock', 'writeoffs'],
};
