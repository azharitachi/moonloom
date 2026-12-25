// Sales tax shown in the cart and checkout. The same sums as the server (api/services/tax): the server still decides
// what is charged when the order is placed, this only shows it before then.
// cfg is settings.tax: { mode, rate, includes, shipping } or null when the store charges no tax.
const { round } = Math;

export function taxOf(cfg, lines, { discount = 0, shipping = 0 } = {}) {
  if (!cfg) return { tax: 0, added: 0, included: true };
  const gross = lines.reduce((total, line) => total + line.amount, 0);
  const off = Math.min(Math.max(0, discount), gross);
  let left = off;
  let tax = 0;
  lines.forEach((line, index) => {
    const share =
      index === lines.length - 1 ? left : gross > 0 ? round((off * line.amount) / gross) : 0;
    left -= share;
    const net = Math.max(0, line.amount - share);
    const result = line.rate == null ? cfg.rate : Number(line.rate);
    tax += cfg.includes ? round((net * result) / (100 + result)) : round((net * result) / 100);
  });
  if (cfg.shipping && shipping > 0)
    tax += cfg.includes
      ? round((shipping * cfg.rate) / (100 + cfg.rate))
      : round((shipping * cfg.rate) / 100);
  return { tax, added: cfg.includes ? 0 : tax, included: cfg.includes };
}

// "Sales tax (16%) included" / "PRA sales tax"… one wording everywhere.
export const taxName = (cfg) => (cfg ? cfg.label || 'Sales tax' : '');

// What a placed order was charged: the label and rate are frozen on the order (tax_note), so a later rate change never rewrites it.
export function noteOf(order) {
  try {
    return order?.tax_note ? JSON.parse(order.tax_note) : null;
  } catch {
    return null;
  }
}
export const taxLabelOf = (order) => {
  const note = noteOf(order);
  return note ? `${note.label || 'Sales tax'} (${note.rate}%)` : 'Sales tax';
};
