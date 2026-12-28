// Looking at a customer's store: its status, usage and plan.
import * as migrations from '../migrations.mjs';
import {
  connect,
  readSubscription,
  withStatusPrefetched,
  show,
  relative,
  readLimits,
  readUsage,
  readFulfilment,
  readPos,
  readTeam,
  readFbr,
  readTax,
  readWarehouses,
  readRx,
  readRestaurant,
  readAppointments,
  readSlots,
  readWhatsapp,
  readInbox,
  readMarketingOpen,
  readIntegrations,
  readRequestLimit,
} from '../subscription-core.mjs';
import { DAY, customerTarget } from './shared.mjs';
import { fbrTokens } from './features.mjs';

// ---- looking at a customer ---------------------------------------------------------------------------------------
export function summarise(row, tz = '+05:00') {
  if (!row) return { managed: false, active: true };
  const end = Date.parse(row.expires_at);
  const now = Date.now();
  return {
    managed: true,
    active: end > now,
    customer: row.customer,
    plan: row.plan || '',
    startedAt: row.started_at,
    expiresAt: new Date(end).toISOString(),
    daysLeft: end > now ? Math.ceil((end - now) / DAY) : 0,
    text: `${show(end, tz)} · ${relative(end, now)}`,
    support: {
      name: row.support_name || '',
      email: row.support_email || '',
      phone: row.support_phone || '',
      whatsapp: row.support_whatsapp || '',
      hours: row.support_hours || '',
    },
  };
}

// How far this store's database is: the last update it has, and how many are waiting (null if it cannot be read).
async function schemaOf(db) {
  try {
    // the list of updates came with the other answers; the table is only created (a write) if it is not there yet
    const currentStatus = await migrations
      .status({ ...db, exec: async () => {} })
      .catch(() => migrations.status(db));
    return {
      applied: currentStatus.applied.length,
      latest: currentStatus.applied.at(-1) || '',
      pending: currentStatus.pending.length,
      pendingNames: currentStatus.pending.map((item) => item.name),
    };
  } catch {
    return null;
  }
}

export async function status(rec) {
  const conn = await connect(customerTarget(rec));
  try {
    const db = await withStatusPrefetched(conn);
    return {
      ...summarise(await readSubscription(db)),
      limits: await readLimits(db),
      usage: await readUsage(db),
      branches: await readFulfilment(db),
      pos: await readPos(db),
      team: await readTeam(db),
      fbr: { ...(await readFbr(db)), tokens: fbrTokens(rec) },
      tax: await readTax(db),
      warehouses: await readWarehouses(db),
      rx: await readRx(db),
      restaurant: await readRestaurant(db),
      appointments: await readAppointments(db),
      slots: await readSlots(db),
      whatsapp: await readWhatsapp(db),
      inbox: await readInbox(db),
      marketingOpen: await readMarketingOpen(db),
      integrations: await readIntegrations(db),
      requests: await readRequestLimit(db),
      schema: await schemaOf(db),
    };
  } finally {
    await conn.close();
  }
}
