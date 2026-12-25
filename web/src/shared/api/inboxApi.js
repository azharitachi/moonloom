import { request, toQuery } from './client.js';

// Shopper side: /api/inbox
export const inboxApi = {
  list: () => request('/inbox'),
  unread: () => request('/inbox/unread'),
  get: (id) => request(`/inbox/${id}`),
  create: (body) => request('/inbox', { method: 'POST', body }),
  reply: (id, body) => request(`/inbox/${id}/reply`, { method: 'POST', body: { body } }),
};

// Staff side: /api/admin/inbox
export const staffInboxApi = {
  list: (params) => request(`/admin/inbox${toQuery(params)}`),
  unread: () => request('/admin/inbox/unread'),
  get: (id) => request(`/admin/inbox/${id}`),
  reply: (id, body) => request(`/admin/inbox/${id}/reply`, { method: 'POST', body: { body } }),
  close: (id) => request(`/admin/inbox/${id}/close`, { method: 'POST', body: {} }),
  reopen: (id) => request(`/admin/inbox/${id}/reopen`, { method: 'POST', body: {} }),
};
