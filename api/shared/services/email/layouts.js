// The frame around every email (header, footer, colours).
import { esc } from './html.js';

function brand(site, item, design, onDark) {
  const currentBrand = site.brand;
  const ink = onDark ? item.headerInk : item.ink;
  const logo =
    design.show_logo && currentBrand.logo_url && /^https?:\/\//.test(currentBrand.logo_url)
      ? `<img src="${esc(currentBrand.logo_url)}" alt="${esc(currentBrand.name)}" height="36" style="display:block;border:0;max-height:36px">`
      : '';
  const name =
    !logo || currentBrand.show_name
      ? `<span style="font-family:${item.head};font-size:22px;font-weight:800;color:${ink}">${logo ? '' : `${esc(currentBrand.mark)} `}${esc(currentBrand.name)}</span>`
      : '';
  return logo && name
    ? `<table role="presentation"><tr><td style="padding-right:10px">${logo}</td><td>${name}</td></tr></table>`
    : logo || name;
}

const footer = (
  site,
  item,
  text,
) => `<div style="padding:22px 8px;text-align:center;font-size:12px;line-height:1.7;color:${item.muted}">
${text}<br>© ${new Date().getFullYear()} ${esc(site.brand.name)}</div>`;

// content = heading + body html already built. Four looks, all coloured from the palette.
export function wrap(layout, { site, p: item, design, heading, content, footerText }) {
  const currentEsc = esc(heading);
  const title = (color, size = 26) =>
    `<h1 style="margin:0 0 16px;font-family:${item.head};font-size:${size}px;line-height:1.25;color:${color}">${currentEsc}</h1>`;
  const pageStart = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${currentEsc}</title></head>
<body style="margin:0;padding:0;background:${item.bg};font-family:${item.body}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${item.bg}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">`;
  const pageEnd = `<tr><td>${footer(site, item, footerText)}</td></tr></table></td></tr></table></body></html>`;

  if (layout === 'minimal') {
    return `${pageStart}<tr><td style="background:#ffffff;padding:34px 32px;border-radius:${item.radius}px">
<div style="text-align:center;padding-bottom:18px;margin-bottom:24px;border-bottom:3px solid ${item.accent}">${brand(site, item, design, false)}</div>${title(item.ink, 24)}${content}</td></tr>${pageEnd}`;
  }
  if (layout === 'bold') {
    return `${pageStart}<tr><td style="background:${item.heroBg};padding:30px 32px 56px;border-radius:${item.radius}px ${item.radius}px 0 0">
<div style="margin-bottom:26px">${brand(site, { ...item, headerInk: item.heroInk }, design, true)}</div>
<h1 style="margin:0;font-family:${item.head};font-size:32px;line-height:1.2;color:${item.heroInk}">${currentEsc}</h1></td></tr>
<tr><td style="background:#ffffff;padding:30px 32px;border-radius:0 0 ${item.radius}px ${item.radius}px">${content}</td></tr>${pageEnd}`;
  }
  if (layout === 'card') {
    return `${pageStart}<tr><td style="background:#ffffff;border-radius:${item.radius}px;border-top:6px solid ${item.accent};overflow:hidden">
<div style="padding:28px 32px 0">${brand(site, item, design, false)}</div><div style="padding:20px 32px 32px">${title(item.primary)}${content}</div></td></tr>${pageEnd}`;
  }
  // classic
  return `${pageStart}<tr><td style="background:${item.headerBg};padding:20px 28px;border-radius:${item.radius}px ${item.radius}px 0 0;${item.headerBg === '#ffffff' ? `border-bottom:3px solid ${item.accent}` : ''}">${brand(site, item, design, true)}</td></tr>
<tr><td style="background:#ffffff;padding:32px;border-radius:0 0 ${item.radius}px ${item.radius}px">${title(item.ink)}${content}</td></tr>${pageEnd}`;
}
