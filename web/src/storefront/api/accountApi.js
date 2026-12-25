import { request } from '../../shared/api/client.js';

export const accountApi = {
  get: () => request('/account'),
  loyalty: () => request('/account/loyalty'),
  saveProfile: (body) => request('/account/profile', { method: 'PUT', body }),
  changePassword: (body) => request('/account/password', { method: 'PUT', body }),
  savePrefs: (body) => request('/account/prefs', { method: 'PUT', body }),
  addAddress: (body) => request('/account/addresses', { method: 'POST', body }),
  updateAddress: (id, body) => request(`/account/addresses/${id}`, { method: 'PUT', body }),
  removeAddress: (id) => request(`/account/addresses/${id}`, { method: 'DELETE' }),
  wishlist: () => request('/account/wishlist'),
  wish: (id) => request(`/account/wishlist/${id}`, { method: 'PUT' }),
  unwish: (id) => request(`/account/wishlist/${id}`, { method: 'DELETE' }),
  upload: (file) => {
    const form = new FormData();
    form.append('file', file);
    return request('/account/uploads', { method: 'POST', form });
  },
  requestReturn: (id, body) => request(`/account/orders/${id}/return`, { method: 'POST', body }),
  claimOrder: (number, phone) =>
    request('/account/orders/claim', { method: 'POST', body: { number, phone } }),
  cancelOrder: (id) => request(`/account/orders/${id}/cancel`, { method: 'POST' }),
};
