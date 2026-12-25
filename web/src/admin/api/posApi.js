import { request, toQuery } from '../../shared/api/client.js';

// What a cashier can do at the till (/api/pos): their shift, the item list, sales, refunds and held carts.
export const posApi = {
  me: () => request('/pos/me'),
  openShift: (openingCash) => request('/pos/shift/open', { method: 'POST', body: { openingCash } }),
  shift: () => request('/pos/shift'),
  closeShift: (countedCash, note) =>
    request('/pos/shift/close', { method: 'POST', body: { countedCash, note } }),
  items: (query, { category, page = 0 } = {}) =>
    request(`/pos/items${toQuery({ q: query, category, page, limit: 24 })}`),
  barcode: (code) => request(`/pos/barcode/${encodeURIComponent(code)}`),
  loyalty: (phone) => request(`/pos/loyalty${toQuery({ phone })}`),
  quote: (body) => request('/pos/quote', { method: 'POST', body }),
  sale: (body) => request('/pos/sales', { method: 'POST', body }),
  sales: (params) => request(`/pos/sales${toQuery(params)}`),
  saleDetail: (id) => request(`/pos/sales/${id}`),
  refund: (id, body) => request(`/pos/sales/${id}/refund`, { method: 'POST', body }),
  holds: () => request('/pos/holds'),
  hold: (body) => request('/pos/holds', { method: 'POST', body }),
  resume: (id) => request(`/pos/holds/${id}/resume`, { method: 'POST' }),
  rxUpload: (form) => request('/pos/rx/upload', { method: 'POST', form }),
  rxSaved: (query) => request(`/pos/rx${toQuery({ q: query })}`),
  dropHold: (id) => request(`/pos/holds/${id}`, { method: 'DELETE' }),
};
