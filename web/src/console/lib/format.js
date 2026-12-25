// Small formatting helpers shared by the Console screens.
export const fmt = (iso) =>
  new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
export const fmtDay = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'never';
export const plural = (number, item) => `${number} ${item}${number === 1 ? '' : 's'}`;
export const isMac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '');

// Is this store big enough for large-shop mode? By products (more than 10,000) or by variants (more than 30,000: the catalog
// load grows with them). Returns a plain sentence saying why, or '' when it is not big.
export const bigStoreWhy = (item, usage) => {
  const entry = usage?.products ?? 0;
  const number = usage?.variants ?? 0;
  const productsAt = item.largeShopAt || 10000;
  const variantsAt = item.largeShopVariantsAt || 30000;
  if (entry > productsAt) return `${entry.toLocaleString()} products`;
  if (number > variantsAt)
    return `${number.toLocaleString()} product variants (sizes, colours and so on)`;
  return '';
};

// Pakistani phone numbers, written the way people read them (copy of scripts/lib/phone.mjs; tests/unit/phone.test.mjs keeps them equal).
//   mobile   0300 1234567        landline   042 35123456        with the country code   +92 300 1234567
export function formatPhone(raw, { international = false } = {}) {
  const text = String(raw ?? '').trim();
  let digits = text.replace(/\D/g, '');
  if (digits.startsWith('0092')) digits = digits.slice(2);
  const abroad = international || text.startsWith('+') || digits.startsWith('92');
  if (!digits) return abroad && text.startsWith('+') ? '+' : '';
  let national = digits.startsWith('92') ? digits.slice(2) : digits.replace(/^0/, '');
  national = national.slice(0, 10);
  const split = (value) => {
    const head = value.startsWith('3') ? 3 : 2; // mobile 3xx, landline: 2 digit area code
    return [value.slice(0, head), value.slice(head)].filter(Boolean).join(' ');
  };
  if (abroad) return national ? `+92 ${split(national)}` : '+92';
  return national ? `0${split(national)}` : '0';
}
