// Formatted text for the agreement and the store contracts.
// The editor in the Console produces a small, safe subset of HTML. Everything saved is cleaned here first, so only these tags,
// and only these few attributes, can ever be stored or shown. Older plain text keeps working: it is shown as paragraphs.
const BLOCK = new Set(['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'hr', 'div', 'pre']);
const INLINE = new Set(['strong', 'b', 'em', 'i', 'u', 's', 'br', 'a', 'sub', 'sup']);
const TABLE = new Set(['table', 'thead', 'tbody', 'tr', 'td', 'th']);
const ALIGN = /^(left|center|right|justify)$/i;
const NBSP = new RegExp(String.fromCharCode(160), 'g');
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const escapeHtml = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (item) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[item],
  );
const unescapeHtml = (text) =>
  String(text).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, label) => {
    if (label[0] === '#') {
      const number =
        label[1].toLowerCase() === 'x'
          ? parseInt(label.slice(2), 16)
          : parseInt(label.slice(1), 10);
      return Number.isFinite(number) && number > 0 && number < 0x110000
        ? String.fromCodePoint(number)
        : '';
    }
    return ENT[label.toLowerCase()] ?? match;
  });

// Is this text already formatted (made by the editor) rather than plain?
const isHtml = (text) => /^\s*<(p|h[1-3]|ul|ol|div|table|blockquote|hr)\b/i.test(String(text));

function safeHref(value) {
  const text = unescapeHtml(value).trim();
  return /^(https?:\/\/|mailto:)/i.test(text) ? text : '';
}

// Keeps the allowed tags and attributes, drops everything else (scripts and styles with their contents, comments, events, unknown tags).
// Repeats a removal until nothing changes, because one pass can join the leftovers into a new match ("<scr<!---->ipt>").
const removeAll = (text, pattern) => {
  let previous;
  let current = text;
  do {
    previous = current;
    current = current.replace(pattern, '');
  } while (current !== previous);
  return current;
};

export function sanitize(html) {
  let text = removeAll(String(html), /<!--[\s\S]*?-->/g);
  text = removeAll(
    text,
    /<(script|style|iframe|object|embed|svg|math|template)\b[\s\S]*?<\/\1\s*>/gi,
  );
  let out = '';
  const open = [];
  const re = /<(\/?)([a-z][a-z0-9]*)\b([^>]*)>|([^<]+)|</gi;
  let match;
  while ((match = re.exec(text))) {
    if (match[4] !== undefined) {
      out += escapeHtml(unescapeHtml(match[4]).replace(NBSP, ' '));
      continue;
    }
    if (!match[2]) {
      out += '&lt;';
      continue;
    }
    const closing = !!match[1];
    let tag = match[2].toLowerCase();
    if (tag === 'div') tag = 'p';
    if (!(BLOCK.has(tag) || INLINE.has(tag) || TABLE.has(tag))) continue;
    if (closing) {
      const at = open.lastIndexOf(tag);
      if (at < 0) continue;
      while (open.length > at) out += `</${open.pop()}>`;
      continue;
    }
    let attrs = '';
    const raw = match[3] || '';
    if (tag === 'a') {
      const href = safeHref(
        (raw.match(/\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i) || []).slice(2).find(Boolean) ||
          '',
      );
      if (!href) continue;
      attrs = ` href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"`;
    } else if (BLOCK.has(tag) || tag === 'td' || tag === 'th') {
      const st =
        (raw.match(/\bstyle\s*=\s*("([^"]*)"|'([^']*)')/i) || []).slice(2).find(Boolean) || '';
      const al =
        (st.match(/text-align\s*:\s*([a-z]+)/i) || [])[1] ||
        (raw.match(/\balign\s*=\s*"?([a-z]+)/i) || [])[1];
      if (al && ALIGN.test(al)) attrs = ` style="text-align:${al.toLowerCase()}"`;
    }
    if (tag === 'br' || tag === 'hr') {
      out += `<${tag}>`;
      continue;
    }
    // a paragraph cannot hold another block: close it first
    if (BLOCK.has(tag) && tag !== 'li') {
      while (open.length && ['p', 'h1', 'h2', 'h3'].includes(open.at(-1)))
        out += `</${open.pop()}>`;
    }
    open.push(tag);
    out += `<${tag}${attrs}>`;
  }
  while (open.length) out += `</${open.pop()}>`;
  return out
    .replace(/<(h[1-3]|li|blockquote)>\s*<\/\1>/g, '')
    .replace(/<p>\s*<\/p>/g, '<p><br></p>')
    .trim();
}

// Plain text as formatted text: blank lines separate paragraphs, single line breaks stay.
function fromPlain(text) {
  return String(text)
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((item) => `<p>${escapeHtml(item).replace(/\n/g, '<br>')}</p>`)
    .join('');
}
export const toHtml = (text) => (isHtml(text) ? sanitize(text) : fromPlain(text));

// Formatted text as plain text, for copying, downloading and the signed record's text version.
export function toPlain(text) {
  if (!isHtml(text)) return String(text);
  const content = removeAll(
    sanitize(text)
      .replace(/<\/(p|h[1-3]|blockquote|tr|ul|ol)>/g, '$&\n\n')
      .replace(/<br>/g, '\n')
      .replace(/<hr>/g, `\n${'-'.repeat(40)}\n\n`)
      .replace(/<\/(td|th)>/g, '\t')
      .replace(/<li>/g, '  • ')
      .replace(/<\/li>/g, '\n'),
    /<[^>]+>/g,
  );
  return unescapeHtml(content)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Fills {name} placeholders. In formatted text the values are escaped, so a store called "A <b>" cannot add markup.
export function fill(text, vars) {
  const html = isHtml(text);
  let out = String(text);
  for (const [key, value] of Object.entries(vars))
    out = out.replaceAll(`{${key}}`, html ? escapeHtml(value) : String(value));
  return out;
}

// What is saved: formatted text cleaned, plain text as it is.
export const clean = (text) => (isHtml(text) ? sanitize(text) : String(text).trim());
