// Admin: dashboard figures, customers and store settings.
import { Hono } from 'hono';
import { LIMITS as limits } from '../../shared/lib/limits.js';
import * as validate from '../../shared/lib/validate.js';
import * as settings from '../../shared/repos/settingsRepo.js';
import * as stats from '../repos/statsRepo.js';
import * as users from '../../shared/repos/userRepo.js';
import { badRequest, notFound } from '../../shared/lib/http.js';

const app = new Hono();

app.get('/dashboard', async (context) => {
  const days = [7, 30, 90].includes(Number(context.req.query('days')))
    ? Number(context.req.query('days'))
    : 0;
  return context.json(await stats.dashboard(context.get('db'), { days }));
});

app.get('/customers', async (context) =>
  context.json({ items: await users.listCustomers(context.get('db')) }),
);

app.get('/customers/:id', async (context) => {
  const detail = await users.customerDetail(context.get('db'), context.req.param('id'));
  if (!detail) throw notFound('Customer not found');
  return context.json(detail);
});

app.get('/settings', async (context) =>
  context.json({ settings: await settings.getAll(context.get('db')) }),
);

app.put('/settings', async (context) => {
  const body = await context.req.json();
  if (body.shipping_fee !== undefined)
    body.shipping_fee = validate.money(body.shipping_fee, 'Delivery fee', {
      min: 0,
      max: limits.shippingFee,
    });
  if (body.free_shipping_over !== undefined)
    body.free_shipping_over = validate.money(body.free_shipping_over, 'Free delivery threshold', {
      min: 0,
      max: limits.freeShippingOver,
    });
  if (body.return_days !== undefined)
    body.return_days = validate.int(body.return_days, 'Return period', { min: 0, max: 365 });
  if (body.whatsapp !== undefined) {
    const digits = String(body.whatsapp).replace(/\D/g, '');
    if (digits && (digits.length < limits.whatsapp.min || digits.length > limits.whatsapp.max))
      throw badRequest(
        `WhatsApp number must be ${limits.whatsapp.min}-${limits.whatsapp.max} digits with the country code`,
      );
    body.whatsapp = digits;
  }
  for (const [key, label, max] of [
    ['bank_name', 'Bank name', 80],
    ['bank_title', 'Account title', 80],
    ['bank_number', 'Account number', 40],
    ['bank_iban', 'IBAN', 40],
    ['bank_branch', 'Branch', 80],
    ['bank_other', 'Other ways to pay', 300],
  ])
    if (body[key] !== undefined)
      body[key] = validate.text(body[key], label, { max, required: false }) || '';
  if (body.receipt_whatsapp !== undefined) {
    const digits = String(body.receipt_whatsapp).replace(/\D/g, '');
    if (digits && (digits.length < limits.whatsapp.min || digits.length > limits.whatsapp.max))
      throw badRequest(
        `The receipt WhatsApp number must be ${limits.whatsapp.min}-${limits.whatsapp.max} digits with the country code`,
      );
    body.receipt_whatsapp = digits;
  }
  if (body.receipt_email !== undefined) {
    const mail = String(body.receipt_email).trim().toLowerCase();
    if (mail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail))
      throw badRequest('The receipt email does not look right');
    body.receipt_email = mail;
  }
  await settings.setMany(context.get('db'), body);
  return context.json({ settings: await settings.getAll(context.get('db')) });
});

export default app;
