import { getToken, request, toQuery } from './client.js';

// Prescriptions: what shoppers do (upload, reuse, resubmit) and what the pharmacist's desk does.
export const rxApi = {
  check: (items) => request('/rx/check', { method: 'POST', body: { items } }),
  upload: (form) => request('/rx/uploads', { method: 'POST', form }),
  mine: () => request('/rx/mine'),
  attach: (body) => request('/rx/orders/attach', { method: 'POST', body }),
};

export const pharmacistApi = {
  me: () => request('/pharmacist/me'),
  queue: (params) => request(`/pharmacist/queue${toQuery(params)}`),
  register: (params) => request(`/pharmacist/register${toQuery(params)}`),
  detail: (id) => request(`/pharmacist/prescriptions/${id}`),
  review: (id, body) => request(`/pharmacist/prescriptions/${id}/review`, { method: 'POST', body }),
  // owner only
  staff: () => request('/admin/rx'),
  addStaff: (body) => request('/admin/rx/pharmacists', { method: 'POST', body }),
  saveStaff: (id, body) => request(`/admin/rx/pharmacists/${id}`, { method: 'PUT', body }),
  removeStaff: (id) => request(`/admin/rx/pharmacists/${id}`, { method: 'DELETE' }),
  resetStaffPassword: (id, password) =>
    request(`/admin/rx/pharmacists/${id}/password`, { method: 'POST', body: { password } }),
};

// The picture is private: fetch it with the sign-in (or the upload's own token) and show it from memory.
export async function fetchRxFile(id, token) {
  const headers = {};
  const currentToken = getToken();
  if (currentToken) headers.Authorization = `Bearer ${currentToken}`;
  const res = await fetch(
    `/api/rx/file/${encodeURIComponent(id)}${token ? `?t=${encodeURIComponent(token)}` : ''}`,
    { headers },
  );
  if (!res.ok)
    throw new Error(
      res.status === 404
        ? 'The prescription file could not be found.'
        : 'The prescription file could not be opened.',
    );
  const blob = await res.blob();
  return { url: URL.createObjectURL(blob), type: blob.type };
}
