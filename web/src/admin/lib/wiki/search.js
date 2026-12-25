// Small full-text search for the admin wiki. No libraries: it indexes every article section once,
// scores title / keyword / heading / body hits, understands prefixes ("promo" finds "promotion"),
// plurals, a few shop-owner synonyms ("coupon" = "code"), and suggests a spelling when nothing matches.
const SYNONYMS = {
  coupon: ['code', 'promo', 'voucher'],
  voucher: ['code', 'coupon'],
  code: ['coupon', 'promo'],
  promo: ['promotion', 'discount', 'code'],
  discount: ['sale', 'promotion', 'offer', 'deal'],
  sale: ['discount', 'promotion', 'offer'],
  offer: ['promotion', 'discount', 'deal'],
  deal: ['offer', 'promotion'],
  cost: ['purchase', 'buying'],
  purchase: ['cost', 'buying'],
  profit: ['margin', 'earn'],
  margin: ['profit'],
  remove: ['delete'],
  delete: ['remove'],
  hide: ['draft', 'inactive'],
  draft: ['hide'],
  size: ['option', 'variant'],
  colour: ['color', 'variant'],
  color: ['colour', 'variant'],
  stock: ['inventory', 'quantity'],
  inventory: ['stock'],
  excel: ['xlsx', 'spreadsheet', 'import'],
  spreadsheet: ['excel', 'import'],
  csv: ['excel', 'import'],
  shortcut: ['keyboard', 'keys', 'hotkey'],
  hotkey: ['shortcut', 'keyboard'],
  keyboard: ['shortcut', 'keys'],
  delivery: ['shipping'],
  shipping: ['delivery'],
  customer: ['shopper', 'buyer', 'user'],
  shopper: ['customer'],
  buyer: ['customer'],
  cancel: ['cancelled'],
  logo: ['brand', 'appearance'],
  theme: ['appearance', 'colour'],
  database: ['postgres', 'd1', 'sync'],
  backup: ['sync', 'export'],
  password: ['login', 'account'],
};

export const tokenize = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/[`*_[\]()#>|]/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((part) => part.length > 1);
const stem = (word) =>
  word.replace(/(ing|ed|es|s)$/, (match, _x, index) =>
    word.length - match.length >= 3 ? '' : match,
  );

function distance(value, bytes) {
  if (Math.abs(value.length - bytes.length) > 2) return 9;
  const data = Array.from({ length: value.length + 1 }, (_, index) => [
    index,
    ...Array(bytes.length).fill(0),
  ]);
  for (let innerIndex = 1; innerIndex <= bytes.length; innerIndex++)
    data[0][innerIndex] = innerIndex;
  for (let index = 1; index <= value.length; index++)
    for (let innerIndex = 1; innerIndex <= bytes.length; innerIndex++)
      data[index][innerIndex] = Math.min(
        data[index - 1][innerIndex] + 1,
        data[index][innerIndex - 1] + 1,
        data[index - 1][innerIndex - 1] + (value[index - 1] === bytes[innerIndex - 1] ? 0 : 1),
      );
  return data[value.length][bytes.length];
}

// plain text of a block, for indexing and snippets
function blockText(value) {
  if (value.p) return value.p;
  if (value.steps) return value.steps.join(' ');
  if (value.list) return value.list.join(' ');
  if (value.tip || value.warn || value.note) return value.tip || value.warn || value.note;
  if (value.example) return `${value.example.title} ${value.example.text}`;
  if (value.table) return [...value.table.head, ...value.table.rows.flat()].join(' ');
  if (value.keys) return value.keys.map((key) => `${key[0].join(' ')} ${key[1]}`).join(' ');
  if (value.faq) return value.faq.map((item) => `${item[0]} ${item[1]}`).join(' ');
  if (value.try) return value.try.label;
  if (value.terms) return value.terms.map((term) => `${term[0]} ${term[1]}`).join(' ');
  return '';
}

export function buildIndex(articles) {
  const vocab = new Set();
  const docs = [];
  for (const article of articles) {
    // one document per section (heading + the blocks under it) so a hit can deep-link to the section
    let section = { id: '', heading: '', texts: [] };
    const flush = () => {
      if (section.texts.length || section.heading)
        docs.push({ article, ...section, text: section.texts.join(' ') });
    };
    for (const item of article.body) {
      if (item.h) {
        flush();
        section = { id: item.id || slug(item.h), heading: item.h, texts: [] };
      } else section.texts.push(blockText(item));
    }
    flush();
    for (const item of [
      ...tokenize(article.title),
      ...(article.keywords || []).flatMap(tokenize),
      ...tokenize(article.summary),
    ])
      vocab.add(item);
    for (const doc of docs.filter((currentDoc) => currentDoc.article === article))
      tokenize(`${doc.heading} ${doc.text}`).forEach((item) => vocab.add(item));
  }
  return { articles, docs, vocab: [...vocab] };
}

export const slug = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function termsFor(word) {
  const base = [word, stem(word)];
  const syn = (SYNONYMS[word] || SYNONYMS[stem(word)] || []).map((item) => ({ t: item, w: 0.5 }));
  return [...new Set(base)].map((item) => ({ t: item, w: 1 })).concat(syn);
}

function scoreText(tokens, terms) {
  let count = 0;
  for (const { t: text, w: item } of terms) {
    for (const tk of tokens) {
      if (tk === text) count += 3 * item;
      else if (tk.startsWith(text) && text.length >= 3) count += 1.5 * item;
      else if (stem(tk) === text) count += 2.5 * item;
    }
  }
  return count;
}

export function search(index, query, { category } = {}) {
  const words = tokenize(query);
  if (!words.length) return { hits: [], suggestion: null, words };
  const byArticle = new Map();
  for (const article of index.articles) {
    if (category && article.category !== category) continue;
    const titleTok = tokenize(article.title);
    const kwTok = (article.keywords || []).flatMap(tokenize);
    const sumTok = tokenize(article.summary);
    let score = 0;
    let matchedWords = 0;
    for (const word of words) {
      const terms = termsFor(word);
      const text =
        scoreText(titleTok, terms) * 8 + scoreText(kwTok, terms) * 5 + scoreText(sumTok, terms) * 2;
      if (text) matchedWords += 1;
      score += text;
    }
    byArticle.set(article.slug, { article, score, matchedWords, sections: [] });
  }
  for (const doc of index.docs) {
    if (category && doc.article.category !== category) continue;
    const headTok = tokenize(doc.heading);
    const bodyTok = tokenize(doc.text);
    let count = 0;
    let matched = 0;
    for (const word of words) {
      const terms = termsFor(word);
      const item = scoreText(headTok, terms) * 4;
      const currentScoreText = scoreText(bodyTok, terms);
      if (item + currentScoreText) matched += 1;
      count += item + Math.min(currentScoreText, 12);
    }
    if (!count) continue;
    const entry = byArticle.get(doc.article.slug);
    entry.score += count;
    if (matched > entry.matchedWords) entry.matchedWords = matched;
    entry.sections.push({
      id: doc.id,
      heading: doc.heading,
      score: count,
      text: doc.text,
      matched,
    });
  }
  // every word must show up somewhere in the article (otherwise 'add product' would list anything that says "add")
  const hits = [...byArticle.values()].filter(
    (item) =>
      item.score > 0 &&
      item.matchedWords >=
        Math.min(words.length, Math.max(1, words.length - (words.length > 3 ? 1 : 0))),
  );
  hits.forEach((hit) => {
    hit.sections.sort((left, right) => right.score - left.score);
  });
  hits.sort((left, right) => right.score - left.score);
  let suggestion = null;
  if (!hits.length) {
    const fixed = words.map((word) => {
      if (index.vocab.includes(word)) return word;
      let best = word;
      let bd = 3;
      for (const item of index.vocab) {
        const currentDistance = distance(word, item);
        if (currentDistance < bd) {
          bd = currentDistance;
          best = item;
        }
      }
      return best;
    });
    if (fixed.join(' ') !== words.join(' ')) suggestion = fixed.join(' ');
    // a typo still finds the guides: search again with the corrected spelling and say so
    if (suggestion) {
      const again = search(index, suggestion, { category });
      if (again.hits.length) return { ...again, suggestion: null, corrected: suggestion };
    }
  }
  return { hits, suggestion, words };
}

// A short piece of text around the first match, as [{ text, hit }] pieces so the UI can mark it.
export function snippet(text, words, length = 160) {
  const clean = String(text || '')
    .replace(/[`*]|\[\[|\]\]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return [];
  const lower = clean.toLowerCase();
  const stems = words.map(stem);
  let at = -1;
  for (const item of [...words, ...stems]) {
    const index = lower.indexOf(item);
    if (index >= 0 && (at < 0 || index < at)) at = index;
  }
  const start = Math.max(0, at - 40);
  const part =
    (start > 0 ? '…' : '') +
    clean.slice(start, start + length) +
    (start + length < clean.length ? '…' : '');
  return highlight(part, words);
}

export function highlight(text, words) {
  const stems = [...new Set([...words, ...words.map(stem)])]
    .filter((item) => item.length > 1)
    .sort((left, right) => right.length - left.length);
  if (!stems.length) return [{ text }];
  const re = new RegExp(
    `(${stems.map((currentStem) => currentStem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
    'ig',
  );
  return String(text)
    .split(re)
    .map((part, index) => ({ text: part, hit: index % 2 === 1 }))
    .filter((item) => item.text);
}
