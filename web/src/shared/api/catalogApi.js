import { request, toQuery } from './client.js';

export const catalogApi = {
  // parts: 'core' (look, name, shipping), 'shop' (branches, prescriptions, tax, loyalty), 'staff' (till, warehouses, FBR, authority)
  settings: (parts = 'core') => request(`/settings?parts=${parts}`),
  categories: () => request('/categories'),
  products: (params) => request(`/products${toQuery(params)}`),
  product: (slug) => request(`/products/${slug}`),
  view: (slug, visitor) => request(`/products/${slug}/view`, { method: 'POST', body: { visitor } }),
  similar: (slug) => request(`/products/${slug}/similar`),
  alsoViewed: (slug) => request(`/products/${slug}/also-viewed`),
  reviews: (slug, params) => request(`/products/${slug}/reviews${toQuery(params)}`),
  review: (slug, body) => request(`/products/${slug}/reviews`, { method: 'POST', body }),
  notify: (slug) => request(`/products/${slug}/notify`, { method: 'POST', body: {} }),
  deals: () => request('/deals'),
  quote: (items, code) =>
    request('/cart/quote', { method: 'POST', body: { items, code: code || undefined } }),
};
