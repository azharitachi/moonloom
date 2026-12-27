// Shopper: the public store settings (look, switches, contact details) in one request.
import { Hono } from 'hono';
import { trackingOn, warehouseMode } from '../../shared/services/stock/ledger.js';
import { getPosMode } from '../../shared/services/pos/index.js';
import { getStore as getFbrStore } from '../../shared/services/fbr/config.js';
import { getStore as getAuthorityStore } from '../../shared/services/authority/config.js';
import { bankOf } from '../../shared/services/store/bank.js';
import { onlineAvailable } from '../../shared/services/jazzcash/index.js';
import { getIntegrations } from '../../shared/services/store/integrations.js';
import { getRxMode } from '../../shared/services/rx/index.js';
import { getInboxMode } from '../../shared/services/inbox/index.js';
import * as tax from '../../shared/services/tax/index.js';
import * as loyalty from '../../shared/services/loyalty/index.js';
import * as appointmentsConfig from '../../shared/services/appointments/config.js';
import * as restaurant from '../../shared/services/restaurant/index.js';
import * as slots from '../../shared/services/slots/index.js';
import * as whatsapp from '../../shared/services/whatsapp/index.js';
import { cached } from '../../shared/lib/memo.js';
import * as settings from '../../shared/repos/settingsRepo.js';
import { getMode } from '../../shared/services/fulfilment/index.js';
import { getConfig } from '../../shared/services/siteConfig/index.js';

const app = new Hono();

// The settings are asked for in parts, so each screen fetches only what it needs (GET /api/settings?parts=core,shop,staff):
//   core   the look, name, shipping, contact, maintenance flag, Turnstile key        (every visitor; the default)
//   shop   the switches the shop window uses: branches, prescriptions, tax, loyalty   (every visitor)
//   staff  the till, warehouse, FBR and authority switches                            (signed-in staff only; others get "off")
//   all    every part above
// Only the parts asked for are looked up, and those lookups run at the same moment.
const PARTS = ['core', 'shop', 'staff'];

app.get('/', async (context) => {
  const db = context.get('db');
  const asked = String(context.req.query('parts') || 'core')
    .split(',')
    .map((part) => part.trim());
  const want = new Set(
    asked.includes('all') ? PARTS : asked.filter((item) => PARTS.includes(item)),
  );
  if (!want.size) want.add('core');
  const staff = !!context.get('user') && context.get('user').role !== 'customer';
  // The answer is the same for everyone with the same parts (and staff or not), so it is kept until the store changes.
  const key = `settings:${[...want].sort()}:${staff}`;
  const out = { ...(await cached(db, key, () => build(context, db, want, staff))) };
  if (want.has('core')) out.maintenance = context.get('subscription')?.active === false; // shows the "back soon" page; the reason is never sent
  return context.json(out);
});

async function build(context, db, want, staff) {
  const out = {};
  const jobs = [];
  if (want.has('core'))
    jobs.push(
      settings.getAll(db).then(async (all) => {
        Object.assign(out, {
          storeName: all.store_name,
          site: await getConfig(db, all),
          shippingFee: Number(all.shipping_fee),
          freeShippingOver: Number(all.free_shipping_over),
          whatsapp: all.whatsapp,
          bank: bankOf(all), // where to send a bank transfer and its receipt, or null
          turnstileSiteKey: context.env.TURNSTILE_SITE_KEY || '',
        });
      }),
    );
  if (want.has('shop'))
    jobs.push(
      getMode(db).then((match) => (out.branches = match.enabled)), // true = the checkout asks delivery or pickup
      onlineAvailable(db).then((on) => (out.payOnline = on)), // true = shoppers may choose "Pay online" (JazzCash)
      getRxMode(db).then((match) => (out.rx = match.enabled)), // true = pharmacy: prescription-only products and uploads
      getInboxMode(db).then((match) => (out.inbox = match.enabled)), // true = shoppers and staff can exchange messages
      tax.getConfig(db).then(
        (item) =>
          (out.tax =
            item.mode === 'none'
              ? null
              : {
                  mode: item.mode,
                  province: item.province,
                  label: item.label,
                  rate: item.rate,
                  includes: item.includes,
                  shipping: item.taxShipping,
                }), // null = no sales tax; otherwise how it is shown
      ),
      slots.getConfig(db).then((item) => {
        out.slots = item.enabled; // true = the store has time slots switched on (the admin shows its Time slots page)
        out.slotsLive = slots.isLive(item); // true = the checkout asks for a delivery or pickup time
      }),
      appointmentsConfig.getConfig(db).then((item) => {
        out.appointments = item.enabled; // true = services are booked at a time with a person
        out.appointmentsWord = item.providerWord;
        out.appointmentsOnly = item.enabled && item.servicesOnly; // true = the shop shows only bookings
      }),
      restaurant.getConfig(db).then((item) => {
        out.restaurant = item.enabled; // true = a menu instead of stock: items are available or not
        out.kitchenOpen = item.open; // false = the kitchen is closed: no orders are taken
        out.prepMinutes = item.prepMinutes; // "ready in about" shown at checkout
      }),
      whatsapp.getConfig(db).then((item) => (out.waUpdates = item.enabled)), // true = checkout offers WhatsApp order updates and the admin shows WhatsApp
      loyalty
        .getConfig(db)
        .then((item) => (out.loyalty = item.enabled ? loyalty.rulesOf(item) : null)), // the rules, or null when points are off
    );
  if (want.has('staff')) {
    if (staff)
      jobs.push(
        warehouseMode(db).then((match) => (out.warehouses = match.enabled)),
        trackingOn(db).then((value) => (out.stock = value)), // receipts, counts, write-offs and expiry
        getIntegrations(db).then(
          (index) =>
            (out.integrations = {
              couriers: index.couriers,
              allowed: index.allowed,
              payments: index.payments,
            }),
        ),
        getPosMode(db).then((match) => (out.pos = match.enabled)),
        getFbrStore(db)
          .catch(() => null)
          .then((item) => (out.fbr = !!item?.enabled)),
        // the provincial authority the till reports to ({short} = PRA | SRB | KPRA), or null
        getAuthorityStore(db)
          .catch(() => null)
          .then(
            (value) =>
              (out.authority = value?.authority
                ? { short: value.authority.short, enabled: value.enabled }
                : null),
          ),
      );
    else
      Object.assign(out, {
        integrations: { couriers: false, allowed: [], payments: false },
        warehouses: false,
        pos: false,
        fbr: false,
        authority: null,
      });
  }
  await Promise.all(jobs);
  return out;
}

export default app;
