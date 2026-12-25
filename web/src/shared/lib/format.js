let currency = { symbol: 'Rs.', position: 'before', locale: 'en-PK' };
export const setCurrency = (currentCurrency) => {
  currency = currentCurrency;
};

export const formatNumber = (number) => Number(number || 0).toLocaleString(currency.locale);
export const formatPrice = (number) => {
  const num = formatNumber(number);
  return currency.position === 'after' ? `${num} ${currency.symbol}` : `${currency.symbol} ${num}`;
};

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export const PAYMENT_LABELS = {
  cod: 'Cash on delivery',
  bank_transfer: 'Bank transfer',
  jazzcash: 'Paid online',
};
export const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
];
export const discountPercent = (price, compare) =>
  compare && compare > price ? Math.round((1 - price / compare) * 100) : 0;

// Variant options default to "Standard" when a product has only one option axis.
export const isStandard = (value) => !value || value === 'Standard';
export const optionText = (...parts) => parts.filter((part) => !isStandard(part)).join(' · ');

// "2d 4h", "5h 12m", "9m": time left until an ISO date (null when there is no end date or it has passed).
export function timeLeft(iso, now = Date.now()) {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return null;
  const floor = Math.floor(ms / 60000);
  const currentFloor = Math.floor(floor / 60);
  const data = Math.floor(currentFloor / 24);
  if (data > 60) return null; // too far away to be useful
  if (data >= 2) return `${data} days`;
  if (data === 1) return `1d ${currentFloor % 24}h`;
  if (currentFloor >= 1) return `${currentFloor}h ${floor % 60}m`;
  return `${Math.max(1, floor)}m`;
}

export const formatDateTime = (iso) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
