// The Products sheet column tax_rate, for stores that charge sales tax: 16, 16%, 0 or Exempt. Blank keeps what is saved.
import { getConfig } from '../../../shared/services/tax/index.js';

export const parseRate = (raw) => {
  const lowerCase = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!lowerCase) return undefined;
  if (/^(exempt|nil|none)$/.test(lowerCase)) return 0;
  const match = lowerCase.match(/^(\d{1,2}(?:\.\d{1,2})?)\s*%?$/);
  if (!match) return NaN;
  const number = Number(match[1]);
  return number <= 50 ? number : NaN;
};

// Returns { on, rates } and takes the tax_rate cell off the FBR details when the store charges tax and FBR is not asked for.
export async function planTax(db, { products, errors }) {
  const cfg = await getConfig(db);
  if (cfg.mode === 'none') return { on: false };
  for (const product of products) {
    if (!product.tax?.rate) continue;
    const rate = parseRate(product.tax.rate);
    if (Number.isNaN(rate))
      errors.push({
        sheet: 'Products',
        row: product.__row,
        message: `tax_rate "${product.tax.rate}" must be a percentage like 16 or 16%, or Exempt`,
      });
    else product.store_tax_rate = rate;
    const { rate: _drop, ...rest } = product.tax;
    product.tax = Object.values(rest).some(Boolean) ? rest : null; // the rest (HS code…) is for FBR
  }
  return { on: true };
}
