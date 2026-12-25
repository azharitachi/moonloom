import { request, toQuery } from '../../shared/api/client.js';

// Stock for owner, branch managers and warehouse staff (/api/stock). Staff always get their own place; the owner names one with loc_type + loc_id.
const post = (path, body) => request(path, { method: 'POST', body: body || {} });
export const stockApi = {
  me: () => request('/stock/me'),
  locations: () => request('/stock/locations'),
  stock: (params) => request(`/stock/stock${toQuery(params)}`),
  items: (params) => request(`/stock/items${toQuery(params)}`),
  batches: (params) => request(`/stock/batches${toQuery(params)}`),
  saveLevels: (body) => request('/stock/levels', { method: 'PUT', body }),
  suggestions: (params) => request(`/stock/suggestions${toQuery(params)}`),
  movements: (params) => request(`/stock/movements${toQuery(params)}`),
  receipts: (params) => request(`/stock/receipts${toQuery(params)}`),
  receive: (body) => post('/stock/receipts', body),
  transfers: (params) => request(`/stock/transfers${toQuery(params)}`),
  transfer: (id) => request(`/stock/transfers/${id}`),
  createTransfer: (body) => post('/stock/transfers', body),
  transferAction: (id, action, body) => post(`/stock/transfers/${id}/${action}`, body),
  availability: (warehouse, ids) =>
    request(`/stock/availability${toQuery({ warehouse, ids: ids.join(',') })}`),
  adjustments: (params) => request(`/stock/adjustments${toQuery(params)}`),
  writeOff: (body) => post('/stock/adjustments', body),
  decide: (id, action, note) => post(`/stock/adjustments/${id}/${action}`, { note }),
  count: (body) => post('/stock/counts', body),
  expiry: (params) => request(`/stock/expiry${toQuery(params)}`),
  updateBatch: (id, body) => request(`/stock/batches/${id}`, { method: 'PUT', body }),
  settings: () => request('/stock/settings'),
  saveSettings: (body) => request('/stock/settings', { method: 'PUT', body }),
  upload: (file) => {
    const form = new FormData();
    form.append('file', file);
    return request('/stock/uploads', { method: 'POST', form });
  },
  report: (type, params) => request(`/stock/reports/${type}${toQuery(params)}`),
};
