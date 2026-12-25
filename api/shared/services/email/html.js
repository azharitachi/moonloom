// Small helpers for email HTML: escaping, filling {placeholders}, paragraphs.
export const esc = (text) =>
  String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// "Hi {{name}}" -> values filled in. HTML-safe by default.
export const fill = (tpl, vars, safe = true) =>
  String(tpl || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) =>
    safe ? esc(vars[key] ?? '') : String(vars[key] ?? ''),
  );

export const paragraphs = (text, vars, item) =>
  fill(text, vars)
    .split(/\n{2,}/)
    .filter((part) => part.trim())
    .map(
      (part) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:${item.ink}">${part.replace(/\n/g, '<br>')}</p>`,
    )
    .join('');
