import { request, toQuery } from './client.js';

// The shopper's side of appointments: choose a service and a person, see free times, book, and manage a booking.
// A booking is found by its number and the phone used (guests), or by being signed in.
export const appointmentsApi = {
  info: () => request('/appointments'),
  providers: (serviceId) => request(`/appointments/services/${serviceId}/providers`),
  times: (providerId, productId) =>
    request(`/appointments/times${toQuery({ providerId, productId })}`),
  book: (body) => request('/appointments', { method: 'POST', body }),
  mine: () => request('/appointments/mine'),
  lookup: (number, phone) =>
    request('/appointments/lookup', { method: 'POST', body: { number, phone } }),
  get: (id, proof) => request(`/appointments/${id}${toQuery(proof)}`),
  timesFor: (id, proof) => request(`/appointments/${id}/times${toQuery(proof)}`),
  cancel: (id, proof, reason) =>
    request(`/appointments/${id}/cancel`, { method: 'POST', body: { ...proof, reason } }),
  move: (id, proof, body) =>
    request(`/appointments/${id}/move`, { method: 'POST', body: { ...proof, ...body } }),
};
