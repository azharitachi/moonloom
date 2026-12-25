import { request } from './client.js';

export const ordersApi = {
  place: (body) => request('/orders', { method: 'POST', body }),
  branchOptions: (items, lat, lng) =>
    request('/branches/options', { method: 'POST', body: { items, lat, lng } }),
  // stores with time slots: the days and times that can still be booked
  slots: () => request('/slots'),
  mine: () => request('/orders/mine'),
  // guests: order number + the phone used at checkout
  track: (number, phone) => request('/orders/track', { method: 'POST', body: { number, phone } }),
  trackReturn: (number, phone, body) =>
    request('/orders/track/return', { method: 'POST', body: { ...body, number, phone } }),
  // bank transfer: a picture of the receipt (order number + phone prove the order is yours)
  paymentProof: (number, phone, file, { reference, amount }) => {
    const form = new FormData();
    form.append('number', number);
    form.append('phone', phone);
    form.append('file', file);
    if (reference) form.append('reference', reference);
    if (amount) form.append('amount', amount);
    return request('/orders/payment-proof', { method: 'POST', form });
  },
  // online payment (JazzCash): a payment link for the order, or { paid: true } when JazzCash already has the money
  pay: (number, phone, opts = {}) =>
    request('/orders/pay', { method: 'POST', body: { number, phone, ...opts } }),
  trackUpload: (number, phone, file) => {
    const form = new FormData();
    form.append('number', number);
    form.append('phone', phone);
    form.append('file', file);
    return request('/orders/track/uploads', { method: 'POST', form });
  },
};
