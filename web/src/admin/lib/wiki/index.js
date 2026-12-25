import { buildIndex, slug } from './search.js';
import { start } from './content/start.js';
import { catalogue } from './content/catalogue.js';
import { selling } from './content/selling.js';
import { store } from './content/store.js';
import { keyboard } from './content/keyboard.js';
import { help } from './content/help.js';

export const CATEGORIES = [
  {
    id: 'start',
    title: 'Start here',
    icon: 'home',
    text: 'Your first hour: set up, find your way around, first sale.',
  },
  {
    id: 'catalogue',
    title: 'Products & stock',
    icon: 'tag',
    text: 'Products, variants, photos, categories, filters, purchase price and profit.',
  },
  {
    id: 'selling',
    title: 'Selling',
    icon: 'box',
    text: 'Promotions, coupon codes, orders, delivery and customers.',
  },
  {
    id: 'store',
    title: 'Your storefront',
    icon: 'palette',
    text: 'Appearance, home page, emails and bulk Excel import.',
  },
  {
    id: 'keyboard',
    title: 'Keyboard & speed',
    icon: 'command',
    text: 'Jump anywhere, fill forms fast, practise the shortcuts.',
  },
  {
    id: 'help',
    title: 'Fixes & answers',
    icon: 'help',
    text: 'When something looks wrong, plus the glossary.',
  },
];

export const ARTICLES = [...start, ...catalogue, ...selling, ...store, ...keyboard, ...help].map(
  (item) => ({
    level: 'Beginner',
    minutes: 3,
    keywords: [],
    related: [],
    context: [],
    ...item,
    body: item.body.map((entry) => (entry.h ? { ...entry, id: entry.id || slug(entry.h) } : entry)),
  }),
);

export const bySlug = Object.fromEntries(ARTICLES.map((article) => [article.slug, article]));
export const INDEX = buildIndex(ARTICLES);

// Which articles help on which admin page: the longest matching path wins.
export function articlesFor(path) {
  const clean = path.replace(/\/$/, '') || '/admin';
  const hits = ARTICLES.filter((article) =>
    article.context.some((item) => clean === item || clean.startsWith(`${item}/`)),
  );
  const exact = hits.filter((hit) => hit.context.includes(clean));
  const list = exact.length ? [...exact, ...hits.filter((hit) => !exact.includes(hit))] : hits;
  return list.length ? list : ARTICLES.filter((article) => article.slug === 'welcome');
}

export const inCategory = (id) => ARTICLES.filter((article) => article.category === id);

// recently opened articles (this browser only)
const KEY = 'moonloom.help.recent';
export const recent = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]').filter((item) => bySlug[item]);
  } catch {
    return [];
  }
};
export const remember = (text) => {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify([text, ...recent().filter((item) => item !== text)].slice(0, 6)),
    );
  } catch {
    /* private mode */
  }
};
