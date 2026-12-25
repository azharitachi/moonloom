// Routes: invoices, receipts and the Cloudflare bill.
import { actorStore } from '../lib/actor.mjs';
import { listCustomers, loadSettings } from '../../../scripts/lib/customers.mjs';
import * as bill from '../lib/invoices.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import * as db from '../../../scripts/lib/db.mjs';
import { fetchCosts } from '../lib/cfcost.mjs';
import { estimate } from '../lib/cfestimate.mjs';
import { OWNER, seen, unknownStore } from '../access.mjs';
import { cache, forget, startJob, statusOf } from '../tasks.mjs';
import { Denied, NOT_HANDLED } from '../errors.mjs';
import * as ct from '../lib/contracts.mjs';
import * as ops from '../../../scripts/lib/ops/index.mjs';
import { monthRange, receivedIn, runsIn, split, statement } from '../lib/commissions.mjs';

// The months that can be picked: this one and the eleven before it.
const lastMonths = (now = new Date()) =>
  Array.from({ length: 12 }, (_, back) => {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    return day.toISOString().slice(0, 7);
  });

// Commission for one month, store by store, and what each person gets. It is worked out on what each store paid the company
// that month (its paid invoices, which are in the Console's own database). A sales partner sees only their own share.
async function commissions(me, query) {
  const range = monthRange(query.get('month'));
  const visible = await seen();
  const partner = me.role === 'manager';
  const mine = String(me.email).toLowerCase();
  const invoices = bill.listInvoices();
  const made = await Promise.all(
    visible.customers.map(async (rec) => {
      const contract = ct.get(rec.slug);
      if (!contract?.terms || !runsIn(contract, range)) return null;
      const brought = ct.broughtBy(contract);
      if (partner && brought.email !== mine) return null;
      if (!contract.terms.commission && !contract.terms.cost) return null;
      const row = {
        slug: rec.slug,
        store: contract.store,
        brought: { kind: brought.kind, email: brought.email, name: visible.name(brought.email) },
      };
      return { ...row, ...split(contract.terms, brought, receivedIn(invoices, rec.slug, range)) };
    }),
  );
  const rows = made.filter(Boolean).sort((left, right) => left.store.localeCompare(right.store));
  const summary = statement(
    rows.filter((row) => !row.problem),
    visible.name,
  );
  const shown = partner
    ? {
        rows: rows.map(({ cost, net, company, gap, ...own }) => own),
        summary: {
          received: summary.received,
          commission: summary.commission,
          paid: summary.paid,
          people: [],
        },
      }
    : { rows, summary };
  return {
    ...shown,
    month: range.month,
    months: lastMonths(),
    currency: loadSettings().bill_currency || 'Rs.',
    partner,
  };
}

// Invoices, receipts and the Cloudflare bill.
export async function billingRoutes({ method, path, body, query, m: match }) {
  const me = actorStore.getStore() || { email: OWNER, role: 'owner' };
  if (method === 'POST' && path === '/api/estimate') return estimate(body); // only does arithmetic
  if (method === 'GET' && path === '/api/billing/commissions') return commissions(me, query);
  if (method === 'GET' && path === '/api/billing/cloudflare') {
    // what Cloudflare has charged this account since the Console (or the first store) was set up
    const since = (
      [
        db.get('cloud', 'main')?.createdAt,
        ...(await seen()).customers.map((customer) => customer.onboardedAt),
      ]
        .filter(Boolean)
        .sort()[0] || new Date().toISOString()
    ).slice(0, 10);
    return fetchCosts({
      token: process.env.CLOUDFLARE_API_TOKEN,
      account: process.env.CLOUDFLARE_ACCOUNT_ID || loadSettings().cfAccount,
      since,
    });
  }
  if (method === 'GET' && path === '/api/billing') {
    // a sales partner sees the billing of the stores they set up, and nothing else
    const manager = actorStore.getStore()?.role === 'manager';
    const visible = await seen();
    const { customers } = visible; // a sales partner's list is already only their own stores
    const mine = new Set(customers.map((customer) => customer.slug));
    const sees = (index) =>
      !visible.hides({ slug: index.slug, by: index.createdBy, role: index.createdByRole });
    const statuses = new Map();
    for (const customer of customers) {
      const hit = cache.get(customer.slug);
      if (hit) statuses.set(customer.slug, hit.value);
      else statusOf(customer).catch(() => {});
    }
    return {
      invoices: bill
        .listInvoices()
        .filter((item) => sees(item) && (!manager || mine.has(item.slug))),
      ...bill.pending(
        customers,
        statuses,
        Date.now(),
        manager || !visible.own
          ? bill.listInvoices().filter((item) => sees(item) && (!manager || mine.has(item.slug)))
          : null,
      ),
      scoped: manager,
      emailReady: bill.emailReady(),
      methods: bill.METHODS,
      stores: customers.map((customer) => ({
        slug: customer.slug,
        name: customer.name,
        adminEmail: customer.adminEmail,
        billing: customer.billing || null,
      })),
      currency: bill.billingSettings().currency,
    };
  }
  if (method === 'POST' && path === '/api/billing/invoices') {
    if (!(await seen()).customers.some((customer) => customer.slug === body.slug))
      throw unknownStore();
    return {
      invoice: await bill.createInvoice({ ...body, createdBy: me.email, createdByRole: me.role }),
    };
  }
  if (method === 'POST' && path === '/api/billing/test-email') {
    const billingSettings = bill.billingSettings();
    await bill.sendMail(
      {
        to: String(body.to || billingSettings.email),
        subject: 'Test from eStore Operations Console',
        html: '<p>Your invoice emails are set up correctly.</p>',
        text: 'Your invoice emails are set up correctly.',
      },
      billingSettings,
    );
    return { ok: true };
  }
  let bm;
  if ((bm = match(/^\/api\/billing\/invoices\/([a-f0-9]+)(?:\/([a-z-]+))?$/))) {
    const [, id, act] = bm;
    {
      const visible = await seen();
      const inv = bill.listInvoices().find((item) => item.id === id);
      if (inv && visible.hides({ slug: inv.slug, by: inv.createdBy, role: inv.createdByRole }))
        throw new UserError('That invoice was not found.');
      if (actorStore.getStore()?.role === 'manager' && (!inv || visible.hides({ slug: inv.slug })))
        throw new Denied('Sales partners can only see the billing of their own stores.');
    }
    if (method === 'GET' && act === 'doc')
      return bill.docFor(id, query.get('kind') === 'receipt' ? 'receipt' : 'invoice');
    if (method === 'POST' && act === 'send')
      return { invoice: await bill.sendInvoice(id, { manual: !!body.manual }) };
    if (method === 'POST' && act === 'receipt') return { invoice: await bill.sendReceipt(id) };
    if (method === 'POST' && act === 'void') return { invoice: bill.voidInvoice(id, body.reason) };
    if (method === 'POST' && act === 'paid')
      return {
        job: startJob('Record payment', async (log) => {
          const markPaid = await bill.markPaid(id, body, log);
          const paidFor = listCustomers().find(
            (item) => item.slug === bill.listInvoices().find((one) => one.id === id)?.slug,
          );
          if (paidFor) await ops.syncMarketingPaid(paidFor).catch(() => null); // the store's marketing request moves to Paid
          for (const item of listCustomers()) forget(item.slug);
          return markPaid;
        }),
      };
  }
  return NOT_HANDLED;
}
