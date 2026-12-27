// JazzCash calls these: the shopper's browser returns here after paying, and JazzCash can also post to the IPN address.
// Neither is trusted by itself: a result counts only when its pp_SecureHash matches the store's Integrity Salt.
import { Hono } from 'hono';
import * as jazzcash from '../../shared/services/jazzcash/index.js';
import * as orders from '../../shared/repos/orderRepo.js';
import { queueBranchOrder, queueEmail } from '../../shared/services/email/index.js';
import * as booking from '../../shared/services/appointments/booking.js';
import { getConfig } from '../../shared/services/appointments/config.js';
import { announce as announce2 } from '../../shared/services/appointments/notify.js';

const app = new Hono();

const fieldsOf = async (context) => {
  const fromEntries = Object.fromEntries(new URL(context.req.url).searchParams);
  if (context.req.method === 'GET') return fromEntries;
  const type = context.req.header('content-type') || '';
  try {
    if (type.includes('json')) return { ...fromEntries, ...(await context.req.json()) };
    return { ...fromEntries, ...Object.fromEntries(await context.req.formData()) };
  } catch {
    return fromEntries;
  }
};

// An online order is only announced (to the shopper and to the branch) once JazzCash confirms the money.
const announce = async (context, out) => {
  if (!out?.fresh) return;
  const placed = await orders.findById(context.get('db'), out.order_id);
  const visit = await booking.findByOrder(context.get('db'), out.order_id).catch(() => null);
  if (visit) {
    announce2(context, await getConfig(context.get('db')), 'appointment_booked', visit); // an appointment is announced as one
    return;
  }
  queueEmail(context, 'order_placed', { order: placed });
  queueBranchOrder(context, placed);
};

// The shopper comes back from JazzCash: check the result, then show them their order.
const back = async (context) => {
  const out = await jazzcash.settle(context.get('db'), await fieldsOf(context));
  if (!out) return context.redirect('/', 303);
  await announce(context, out);
  const visit = await booking.findByOrder(context.get('db'), out.order_id).catch(() => null);
  return context.redirect(
    `/${visit ? 'appointment' : 'order'}/${encodeURIComponent(out.order_number)}?payment=${out.state}`,
    303,
  );
};
app.post('/jazzcash/return', back);
app.get('/jazzcash/return', back);

const ipn = async (context) => {
  const answer = await jazzcash.handleIpn(
    context.get('db'),
    context.req.param('secret'),
    await fieldsOf(context),
  );
  await announce(context, answer.out);
  return context.json({ ok: true });
};
app.post('/jazzcash/ipn/:secret', ipn);
app.get('/jazzcash/ipn/:secret', ipn);

export default app;
