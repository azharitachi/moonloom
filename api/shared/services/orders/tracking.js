import { badRequest } from '../../lib/http.js';

// Couriers offered in the "Ship" form. `url` is either a link with {tracking_number} in it (the customer lands straight on
// the parcel) or just the courier's own page (the number is shown next to it to copy). The admin can always type a
// different courier name and paste a full link, like "Other / custom" in Shopify and WooCommerce.
// Only links that are known to be stable are listed; couriers without one still work, with the number shown to the customer.
export const CARRIERS = [
  { name: 'TCS', url: 'https://www.tcsexpress.com' },
  { name: 'Leopards Courier', url: 'https://www.leopardscourier.com' },
  { name: 'PostEx', url: 'https://postex.pk' },
  { name: 'BlueEx', url: '' },
  { name: 'Trax', url: '' },
  { name: 'M&P', url: '' },
  { name: 'Call Courier', url: '' },
  { name: 'Swyft Logistics', url: '' },
  { name: 'Rider', url: '' },
  { name: 'Daewoo FastEx', url: '' },
  { name: 'Stallion Courier', url: '' },
  { name: 'Kangaroo Logistics', url: '' },
  { name: 'Tranzo', url: '' },
  { name: 'Mark Cargo', url: '' },
  { name: 'Pakistan Post', url: '' },
  { name: 'Bykea', url: '' },
  {
    name: 'DHL',
    url: 'https://www.dhl.com/global-en/home/tracking.html?tracking-id={tracking_number}',
  },
  { name: 'FedEx', url: 'https://www.fedex.com/fedextrack/?trknbr={tracking_number}' },
  { name: 'UPS', url: 'https://www.ups.com/track?tracknum={tracking_number}' },
];

const isLink = (url) => /^https?:\/\/[^\s<>"']+$/i.test(url);
const fillLink = (url, number) => url.replace(/\{tracking_number\}/g, encodeURIComponent(number));

// Cleans what the admin typed. Nothing is required: a shipped order can go out with no tracking at all.
// Returns null when there is nothing to save.
export function parseTracking(input) {
  if (!input || typeof input !== 'object') return null;
  const carrier = String(input.carrier ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  const number = String(input.number ?? input.tracking_number ?? '').trim();
  const url = String(input.url ?? input.tracking_url ?? '').trim();
  if (!carrier && !number && !url) return null;
  if (carrier.length > 60) throw badRequest('Courier name can be at most 60 characters');
  if (number.length > 80) throw badRequest('Tracking number can be at most 80 characters');
  if (/[\s<>"']/.test(number))
    throw badRequest('The tracking number should not contain spaces or quotes');
  if (url && (url.length > 500 || !isLink(url)))
    throw badRequest('The tracking link must start with http:// or https://');
  if (!number && !url)
    throw badRequest('Enter the tracking number (or a link), or leave tracking empty');
  const known = CARRIERS.find(
    (currentCarrier) => currentCarrier.name.toLowerCase() === carrier.toLowerCase(),
  );
  const tpl = url || known?.url || '';
  const tracking_url = tpl
    ? tpl.includes('{tracking_number}')
      ? number
        ? fillLink(tpl, number)
        : ''
      : tpl
    : '';
  return { carrier: known?.name || carrier, tracking_number: number, tracking_url };
}
