import { request } from './client.js';

export const authApi = {
  login: (body) => request('/auth/login', { method: 'POST', body }),
  register: (body) => request('/auth/register', { method: 'POST', body }),
  forgot: (email) => request('/auth/forgot', { method: 'POST', body: { email } }),
  checkReset: (token) => request(`/auth/reset/${encodeURIComponent(token)}`),
  reset: (token, password) => request('/auth/reset', { method: 'POST', body: { token, password } }),
  impersonate: (code) => request('/auth/impersonate', { method: 'POST', body: { code } }),
  me: () => request('/auth/me'),
};
