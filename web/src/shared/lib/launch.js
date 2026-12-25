import { formatDate } from './format.js';

// Same rule as the server (api/shared/services/products/launch.js): upcoming while there is a launch row and
// the price is still to be announced, or there is no date yet, or the date has not come.
export function isUpcoming(launch, now = Date.now()) {
  if (!launch) return false;
  return !!launch.price_tba || !launch.launch_at || new Date(launch.launch_at).getTime() > now;
}

// "Coming 1 Dec 2026" or "Coming soon" (date not announced yet)
export const comingLabel = (product) =>
  product.launch_at ? `Coming ${formatDate(product.launch_at)}` : 'Coming soon';

// What the server did for the people waiting for this product
export const noticeText = (number) =>
  number.off
    ? `Nobody was emailed: the “${number.kind.replace('product_', '').replace('_', ' ')}” email is switched off in Email settings.`
    : number.sending
      ? `Emailing ${number.sending} ${number.sending === 1 ? 'person' : 'people'} waiting for “${number.product}”${number.waiting > number.sending ? ` (${number.waiting - number.sending} more: use “Send email now” on the product)` : ''}.`
      : '';
