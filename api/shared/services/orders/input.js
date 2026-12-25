// Checks the checkout form.
import { badRequest } from '../../lib/http.js';
import { LIMITS as limits } from '../../lib/limits.js';
import * as validate from '../../lib/validate.js';

const PAYMENT_METHODS = ['cod', 'bank_transfer', 'jazzcash'];

// Validates the checkout payload. Prices are NEVER taken from the client.
export function parseCheckout(body) {
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) throw badRequest('Your cart is empty');
  if (items.length > 50) throw badRequest('Too many items in one order');

  const { paymentMethod } = body;
  if (!PAYMENT_METHODS.includes(paymentMethod)) throw badRequest('Choose a payment method');

  const account = body.account || {};
  return {
    customer: {
      name: validate.text(body.customer?.name, 'Name', { max: limits.personName }),
      email: validate.email(body.customer?.email),
      phone: validate.phone(body.customer?.phone),
    },
    shipping: {
      address: validate.text(body.shipping?.address, 'Address', { max: limits.address }),
      city: validate.text(body.shipping?.city, 'City', { max: limits.city }),
      notes: validate.text(body.shipping?.notes, 'Notes', {
        max: limits.riderNote,
        required: false,
      }),
    },
    paymentMethod,
    couponCode: validate.text(body.couponCode, 'Code', {
      max: limits.promoCode.max,
      required: false,
    }),
    items: items.map((item) => ({
      variantId: validate.text(item.variantId, 'Item', { max: 64 }),
      qty: validate.int(item.qty, 'Quantity', { min: 1, max: limits.qtyPerLine }),
    })),
    // only used by stores with branches: { method: 'delivery' | 'pickup', lat, lng, branchId }
    fulfilment:
      body.fulfilment && typeof body.fulfilment === 'object'
        ? {
            method: String(body.fulfilment.method || ''),
            branchId:
              typeof body.fulfilment.branchId === 'string'
                ? body.fulfilment.branchId.slice(0, 64)
                : '',
            lat:
              Number.isFinite(Number(body.fulfilment.lat)) &&
              body.fulfilment.lat !== null &&
              body.fulfilment.lat !== ''
                ? Number(body.fulfilment.lat)
                : null,
            lng:
              Number.isFinite(Number(body.fulfilment.lng)) &&
              body.fulfilment.lng !== null &&
              body.fulfilment.lng !== ''
                ? Number(body.fulfilment.lng)
                : null,
          }
        : null,
    // only used by stores with time slots: { day: '2026-12-10', start: '09:00' }
    slot:
      body.slot && typeof body.slot === 'object'
        ? {
            day: String(body.slot.day || '').slice(0, 10),
            start: String(body.slot.start || '').slice(0, 5),
          }
        : null,
    saveAddress: !!body.saveAddress,
    createAccount: !!account.create,
    password: account.create ? validate.password(account.password) : null,
  };
}
