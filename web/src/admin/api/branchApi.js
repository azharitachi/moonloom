import { request, toQuery } from '../../shared/api/client.js';

// What a branch's own staff can do (/api/branch): their orders and their stock.
export const branchApi = {
  me: () => request('/branch/me'),
  orders: (params) => request(`/branch/orders${toQuery(params)}`),
  order: (id) => request(`/branch/orders/${id}`),
  setStatus: (id, status, tracking) =>
    request(`/branch/orders/${id}/status`, { method: 'PATCH', body: { status, tracking } }),
  setTracking: (id, tracking, notify) =>
    request(`/branch/orders/${id}/tracking`, { method: 'PATCH', body: { tracking, notify } }),
  couriers: () => request('/branch/couriers'),
  ship: (id, body) => request(`/branch/orders/${id}/ship`, { method: 'POST', body }),
  cancelShipment: (id) => request(`/branch/shipments/${id}/cancel`, { method: 'POST' }),
  advanceShipment: (id, status) =>
    request(`/branch/shipments/${id}/advance`, { method: 'POST', body: { status } }),
  receiveReturn: (id) => request(`/branch/shipments/${id}/receive-return`, { method: 'POST' }),
  stock: (params) => request(`/branch/stock${toQuery(params)}`),
  saveStock: (items) => request('/branch/stock', { method: 'PUT', body: { items } }),
};
