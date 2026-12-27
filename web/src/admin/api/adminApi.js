import { getToken, request, toQuery } from '../../shared/api/client.js';

// CRUD helper for /api/admin/<name>
const resource = (name) => ({
  list: (params) => request(`/admin/${name}${toQuery(params)}`),
  get: (id) => request(`/admin/${name}/${id}`),
  create: (body) => request(`/admin/${name}`, { method: 'POST', body }),
  update: (id, body) => request(`/admin/${name}/${id}`, { method: 'PUT', body }),
  remove: (id) => request(`/admin/${name}/${id}`, { method: 'DELETE' }),
});

export const adminApi = {
  access: () => request('/admin/access'),
  team: {
    get: () => request('/admin/team'),
    add: (body) => request('/admin/team/members', { method: 'POST', body }),
    setPermissions: (id, permissions) =>
      request(`/admin/team/members/${id}`, { method: 'PUT', body: { permissions } }),
    invite: (id) => request(`/admin/team/members/${id}/invite`, { method: 'POST' }),
    revoke: (id) => request(`/admin/team/members/${id}/revoke`, { method: 'POST' }),
    restore: (id) => request(`/admin/team/members/${id}/restore`, { method: 'POST' }),
    remove: (id) => request(`/admin/team/members/${id}`, { method: 'DELETE' }),
  },
  signInAs: {
    list: () => request('/admin/impersonate'),
    start: (id) => request(`/admin/impersonate/${id}`, { method: 'POST' }),
  },
  subscription: () => request('/admin/subscription'),
  limits: () => request('/admin/limits'),
  email: {
    get: () => request('/admin/email'),
    save: (body) => request('/admin/email', { method: 'PUT', body }),
    preview: (body) => request('/admin/email/preview', { method: 'POST', body }),
    test: (body) => request('/admin/email/test', { method: 'POST', body }),
    log: () => request('/admin/email/log'),
  },
  import: (body, dry) => request(`/admin/import${dry ? '?dry=1' : ''}`, { method: 'POST', body }),
  products: {
    ...resource('products'),
    notify: (id) => request(`/admin/products/${id}/notify`),
    notifySend: (id) => request(`/admin/products/${id}/notify/send`, { method: 'POST' }),
  },
  categories: resource('categories'),
  warehouses: {
    ...resource('warehouses'),
    staff: (id) => request(`/admin/warehouses/${id}/staff`),
    addStaff: (id, body) => request(`/admin/warehouses/${id}/staff`, { method: 'POST', body }),
    removeStaff: (id, uid) => request(`/admin/warehouses/${id}/staff/${uid}`, { method: 'DELETE' }),
    staffPassword: (id, uid, password) =>
      request(`/admin/warehouses/${id}/staff/${uid}/password`, {
        method: 'POST',
        body: { password },
      }),
  },
  prices: {
    list: () => request('/admin/products/prices'),
    check: (body) => request('/admin/products/prices?dry=1', { method: 'POST', body }),
    save: (body) => request('/admin/products/prices', { method: 'POST', body }),
  },
  productExpiry: {
    get: (id) => request(`/admin/products/${id}/expiry`),
    set: (id, has_expiry) =>
      request(`/admin/products/${id}/expiry`, { method: 'PUT', body: { has_expiry } }),
  },
  branches: {
    ...resource('branches'),
    stock: (id, params) => request(`/admin/branches/${id}/stock${toQuery(params)}`),
    saveStock: (id, items) =>
      request(`/admin/branches/${id}/stock`, { method: 'PUT', body: { items } }),
    trackStock: () => request('/admin/branches/stock-tracking', { method: 'PUT' }),
    staff: (id) => request(`/admin/branches/${id}/staff`),
    addStaff: (id, body) => request(`/admin/branches/${id}/staff`, { method: 'POST', body }),
    removeStaff: (id, uid) => request(`/admin/branches/${id}/staff/${uid}`, { method: 'DELETE' }),
    staffPassword: (id, uid, password) =>
      request(`/admin/branches/${id}/staff/${uid}/password`, {
        method: 'POST',
        body: { password },
      }),
  },
  authority: {
    overview: () => request('/admin/authority'),
    saveSettings: (body) => request('/admin/authority/settings', { method: 'PUT', body }),
    saveOutlet: (id, body) => request(`/admin/authority/outlets/${id}`, { method: 'PUT', body }),
    invoices: (params) => request(`/admin/authority/invoices${toQuery(params)}`),
    invoice: (id) => request(`/admin/authority/invoices/${id}`),
    retry: (id) => request(`/admin/authority/invoices/${id}/retry`, { method: 'POST' }),
    dismiss: (id) => request(`/admin/authority/invoices/${id}/dismiss`, { method: 'POST' }),
    retryAll: () => request('/admin/authority/retry-all', { method: 'POST' }),
  },
  tax: {
    get: () => request('/admin/tax'),
    save: (body) => request('/admin/tax', { method: 'PUT', body }),
  },
  appointments: {
    overview: () => request('/admin/appointments'),
    saveSettings: (body) => request('/admin/appointments', { method: 'PUT', body }),
    day: (day) => request(`/admin/appointments/day/${day}`),
    list: (params) => request(`/admin/appointments/list${toQuery(params)}`),
    get: (id) => request(`/admin/appointments/item/${id}`),
    times: (params) => request(`/admin/appointments/times${toQuery(params)}`),
    book: (body) => request('/admin/appointments/book', { method: 'POST', body }),
    cancel: (id, reason) =>
      request(`/admin/appointments/item/${id}/cancel`, { method: 'POST', body: { reason } }),
    status: (id, status) =>
      request(`/admin/appointments/item/${id}/status`, { method: 'POST', body: { status } }),
    move: (id, body) => request(`/admin/appointments/item/${id}/move`, { method: 'POST', body }),
    services: () => request('/admin/appointments/services'),
    saveService: (id, body) =>
      request(`/admin/appointments/services/${id}`, { method: 'PUT', body }),
    providers: () => request('/admin/appointments/providers'),
    createProvider: (body) => request('/admin/appointments/providers', { method: 'POST', body }),
    saveProvider: (id, body) =>
      request(`/admin/appointments/providers/${id}`, { method: 'PUT', body }),
    removeProvider: (id) => request(`/admin/appointments/providers/${id}`, { method: 'DELETE' }),
    addOff: (id, body) =>
      request(`/admin/appointments/providers/${id}/off`, { method: 'POST', body }),
    removeOff: (id, offId) =>
      request(`/admin/appointments/providers/${id}/off/${offId}`, { method: 'DELETE' }),
  },
  restaurant: {
    board: () => request('/admin/restaurant'),
    kitchen: (body) => request('/admin/restaurant', { method: 'PUT', body }),
    available: (body) => request('/admin/restaurant/items', { method: 'PUT', body }),
  },
  whatsapp: {
    overview: () => request('/admin/whatsapp'),
    save: (body) => request('/admin/whatsapp', { method: 'PUT', body }),
    test: (phone) => request('/admin/whatsapp/test', { method: 'POST', body: { phone } }),
  },
  slots: {
    config: () => request('/admin/slots'),
    save: (body) => request('/admin/slots', { method: 'PUT', body }),
    schedule: (days = 7) => request(`/admin/slots/schedule?days=${days}`),
  },
  loyalty: {
    config: () => request('/admin/loyalty'),
    save: (body) => request('/admin/loyalty', { method: 'PUT', body }),
    members: (params) => request(`/admin/loyalty/members${toQuery(params)}`),
    member: (id) => request(`/admin/loyalty/members/${id}`),
    adjust: (id, body) => request(`/admin/loyalty/members/${id}/adjust`, { method: 'POST', body }),
  },
  fbr: {
    overview: () => request('/admin/fbr'),
    saveBusiness: (body) => request('/admin/fbr/business', { method: 'PUT', body }),
    saveSettings: (body) => request('/admin/fbr/settings', { method: 'PUT', body }),
    addBusiness: (body) => request('/admin/fbr/businesses', { method: 'POST', body }),
    updateBusiness: (id, body) => request(`/admin/fbr/businesses/${id}`, { method: 'PUT', body }),
    removeBusiness: (id) => request(`/admin/fbr/businesses/${id}`, { method: 'DELETE' }),
    saveBranch: (id, body) => request(`/admin/fbr/branches/${id}`, { method: 'PUT', body }),
    reference: (name, params) => request(`/admin/fbr/reference/${name}${toQuery(params)}`),
    product: (id) => request(`/admin/fbr/products/${id}`),
    saveProduct: (id, body) => request(`/admin/fbr/products/${id}`, { method: 'PUT', body }),
    missing: () => request('/admin/fbr/missing'),
    products: (params) => request(`/admin/fbr/products${toQuery(params)}`),
    invoices: (params) => request(`/admin/fbr/invoices${toQuery(params)}`),
    invoice: (id) => request(`/admin/fbr/invoices/${id}`),
    retry: (id) => request(`/admin/fbr/invoices/${id}/retry`, { method: 'POST' }),
    retryAll: () => request('/admin/fbr/retry-all', { method: 'POST' }),
    scenarios: (profile) => request(`/admin/fbr/scenarios${toQuery({ profile })}`),
    saveScenario: (profile, id, body) =>
      request(`/admin/fbr/scenarios/${id}${toQuery({ profile })}`, { method: 'PUT', body }),
    runScenarios: (body) => request('/admin/fbr/scenarios/run', { method: 'POST', body }),
  },
  pos: {
    list: () => request('/admin/pos'),
    saveSettings: (body) => request('/admin/pos/settings', { method: 'PUT', body }),
    addCashier: (body) => request('/admin/pos/cashiers', { method: 'POST', body }),
    updateCashier: (id, body) => request(`/admin/pos/cashiers/${id}`, { method: 'PUT', body }),
    removeCashier: (id) => request(`/admin/pos/cashiers/${id}`, { method: 'DELETE' }),
    cashierPassword: (id, password) =>
      request(`/admin/pos/cashiers/${id}/password`, { method: 'POST', body: { password } }),
    discountRules: () => request('/admin/pos/discount-rules'),
    searchRuleProducts: (term) =>
      request(`/admin/pos/discount-rules/search${toQuery({ q: term })}`),
    setDiscountRule: (productId, maxPct) =>
      request(`/admin/pos/discount-rules/${productId}`, {
        method: 'PUT',
        body: { max_pct: maxPct },
      }),
    report: (params) => request(`/admin/pos/report${toQuery(params)}`),
    closeShift: (id, body) => request(`/admin/pos/shifts/${id}/close`, { method: 'POST', body }),
    sale: (id) => request(`/admin/pos/sales/${id}`),
  },
  reports: {
    options: () => request('/admin/reports/options'),
    run: (type, params) => request(`/admin/reports/${type}${toQuery(params)}`),
  },
  discounts: resource('discounts'),
  orders: {
    ...resource('orders'),
    setStatus: (id, status, tracking) =>
      request(`/admin/orders/${id}/status`, { method: 'PATCH', body: { status, tracking } }),
    markReturned: (id, body) => request(`/admin/orders/${id}/returns`, { method: 'POST', body }),
    decideReturn: (rid, body) => request(`/admin/orders/returns/${rid}`, { method: 'PATCH', body }),
    moveToBranch: (id, branchId) =>
      request(`/admin/orders/${id}/branch`, { method: 'PATCH', body: { branchId } }),
    carriers: () => request('/admin/orders/carriers'),
    setTracking: (id, tracking, notify) =>
      request(`/admin/orders/${id}/tracking`, { method: 'PATCH', body: { tracking, notify } }),
    ship: (id, body) => request(`/admin/orders/${id}/ship`, { method: 'POST', body }),
    shipBulk: (body) => request('/admin/orders/ship-bulk', { method: 'POST', body }),
    markPaid: (id, body) => request(`/admin/orders/${id}/payment/paid`, { method: 'POST', body }),
    rejectProof: (id, body) =>
      request(`/admin/orders/${id}/payment/reject`, { method: 'POST', body }),
    undoPaid: (id) => request(`/admin/orders/${id}/payment/undo`, { method: 'POST' }),
  },
  activity: (params) => request(`/admin/activity${toQuery(params)}`),
  payments: {
    get: () => request('/admin/payments'),
    save: (body) => request('/admin/payments', { method: 'PUT', body }),
  },
  couriers: {
    overview: () => request('/admin/couriers'),
    available: () => request('/admin/couriers/available'),
    save: (id, body) => request(`/admin/couriers/${id}`, { method: 'PUT', body }),
    test: (id) => request(`/admin/couriers/${id}/test`, { method: 'POST' }),
    shipments: (params) => request(`/admin/couriers/shipments${toQuery(params)}`),
    sync: () => request('/admin/couriers/sync', { method: 'POST' }),
    cancel: (id) => request(`/admin/couriers/shipments/${id}/cancel`, { method: 'POST' }),
    advance: (id, status) =>
      request(`/admin/couriers/shipments/${id}/advance`, { method: 'POST', body: { status } }),
    receiveReturn: (id) =>
      request(`/admin/couriers/shipments/${id}/receive-return`, { method: 'POST' }),
    cod: () => request('/admin/couriers/cod'),
    settle: (ids) => request('/admin/couriers/cod/settle', { method: 'POST', body: { ids } }),
  },
  migrate: {
    sources: () => request('/admin/migrate/sources'),
    test: (source, creds) =>
      request(`/admin/migrate/${source}/test`, { method: 'POST', body: { creds } }),
    page: (source, body) => request(`/admin/migrate/${source}/page`, { method: 'POST', body }),
    copyImages: (skip, all = false) =>
      request('/admin/migrate/images', { method: 'POST', body: { skip, all } }),
    imagesLeft: (all = false) => request(`/admin/migrate/images${all ? '?all=1' : ''}`),
  },
  filters: {
    ...resource('filters'),
    reorder: (ids) => request('/admin/filters/order', { method: 'PUT', body: { ids } }),
  },
  appearance: {
    get: () => request('/admin/appearance'),
    save: (body) => request('/admin/appearance', { method: 'PUT', body }),
  },
  dashboard: (days = 0) => request(`/admin/dashboard${days ? `?days=${days}` : ''}`),
  reviews: {
    list: (params) => request(`/admin/reviews${toQuery(params)}`),
    hide: (id) => request(`/admin/reviews/${id}/hide`, { method: 'POST' }),
    show: (id) => request(`/admin/reviews/${id}/show`, { method: 'POST' }),
    remove: (id) => request(`/admin/reviews/${id}`, { method: 'DELETE' }),
  },
  marketing: {
    list: () => request('/admin/marketing'),
    targets: () => request('/admin/marketing/targets'),
    create: (body) => request('/admin/marketing', { method: 'POST', body }),
    cancel: (id) => request(`/admin/marketing/${id}/cancel`, { method: 'POST' }),
  },
  customers: () => request('/admin/customers'),
  customer: (id) => request(`/admin/customers/${id}`),
  clearPreview: () => request('/admin/clear-data'),
  clearAll: (confirm) => request('/admin/clear-data', { method: 'POST', body: { confirm } }),
  settings: () => request('/admin/settings'),
  saveSettings: (body) => request('/admin/settings', { method: 'PUT', body }),
  upload: (file) => {
    const form = new FormData();
    form.append('file', file);
    return request('/admin/uploads', { method: 'POST', form });
  },
};

// A bank transfer receipt is private: fetch it with the admin sign-in and show it from memory.
export async function fetchProofFile(orderId, proofId) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(
    `/api/admin/orders/${encodeURIComponent(orderId)}/payment/${encodeURIComponent(proofId)}/file`,
    { headers },
  );
  if (!res.ok) throw new Error('The receipt could not be opened.');
  const blob = await res.blob();
  return { url: URL.createObjectURL(blob), type: blob.type };
}
