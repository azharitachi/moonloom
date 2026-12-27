// What emails and WhatsApp messages about an appointment are made from.
import { queueEmail } from '../email/index.js';
import { queueWhatsApp } from '../whatsapp/index.js';
import { shape } from './booking.js';

export const notifyData = (config, row, note = '') => ({
  order: {
    id: row.order_id,
    order_number: row.order_number,
    customer_name: row.customer_name,
    email: row.email,
    phone: row.phone,
    user_id: row.user_id,
    payment_method: row.payment_method,
    total: row.total,
  },
  appointment: shape(row, config),
  place: config.placeNote,
  note,
});

// The customer's email (when they gave one), and a WhatsApp message for a new booking (only if they agreed to it).
export function announce(context, config, event, row, note = '') {
  const data = notifyData(config, row, note);
  if (row.email) queueEmail(context, event, data);
  if (event === 'appointment_booked') queueWhatsApp(context, event, data);
}
