// Formatted text for the agreement and contracts. What is stored is a small, safe subset of HTML (the server cleans it again).
// Older plain text is shown as paragraphs.
const RICH_TAGS = new Set([
  'P', 'H1', 'H2', 'H3', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'HR', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'SUB', 'SUP',
  'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'A',
]); // prettier-ignore
const NBSP = new RegExp(String.fromCharCode(160), 'g');
const RICH_ALIGN = /^(left|center|right|justify)$/;
export const isRichHtml = (text) =>
  /^\s*<(p|h[1-3]|ul|ol|div|table|blockquote|hr)\b/i.test(String(text));
export const plainToRich = (text) =>
  String(text)
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((item) => {
      const element = document.createElement('p');
      item.split('\n').forEach((line, index) => {
        if (index) element.append(document.createElement('br'));
        element.append(document.createTextNode(line));
      });
      return element.outerHTML;
    })
    .join('');

// Copies only the allowed tags (and text-align) out of some HTML.
export function cleanRich(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}`, 'text/html');
  const out = document.createElement('div');
  const walk = (from, to) => {
    for (const node of [...from.childNodes]) {
      if (node.nodeType === 3) {
        to.append(document.createTextNode(node.nodeValue.replace(NBSP, ' ')));
      } else if (node.nodeType === 1) {
        let tag = node.tagName;
        if (
          ['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE'].includes(tag)
        )
          continue;
        if (tag === 'DIV') tag = 'P';
        // spans from pasted text, and anything unknown: keep the words, drop the tag
        const bold = node.style?.fontWeight >= 600 || node.style?.fontWeight === 'bold';
        const ital = node.style?.fontStyle === 'italic';
        const under = /underline/.test(node.style?.textDecoration || '');
        if (!RICH_TAGS.has(tag)) {
          let host = to;
          if (tag === 'SPAN' && (bold || ital || under)) {
            const wrap = (name, parent) => {
              const element = document.createElement(name);
              parent.append(element);
              return element;
            };
            if (bold) host = wrap('strong', host);
            if (ital) host = wrap('em', host);
            if (under) host = wrap('u', host);
          }
          walk(node, host);
          continue;
        }
        if (tag === 'A') {
          const href = node.getAttribute('href') || '';
          if (!/^(https?:\/\/|mailto:)/i.test(href.trim())) {
            walk(node, to);
            continue;
          }
        }
        const el = document.createElement(tag.toLowerCase());
        if (tag === 'A') {
          el.setAttribute('href', node.getAttribute('href').trim());
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener noreferrer');
        }
        const align = node.style?.textAlign || node.getAttribute?.('align') || '';
        if (
          RICH_ALIGN.test(align) &&
          align !== 'left' &&
          /^(P|H1|H2|H3|LI|BLOCKQUOTE|TD|TH)$/.test(tag)
        )
          el.style.textAlign = align;
        if (tag !== 'BR' && tag !== 'HR') walk(node, el);
        to.append(el);
      }
    }
  };
  walk(doc.body, out);
  return out.innerHTML;
}
export const richHtml = (text) => (isRichHtml(text) ? cleanRich(text) : plainToRich(text));
