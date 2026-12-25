// Marketing requests of one store: read them with a ready campaign, invoice, note the payment, start, finish with results.
// The store's owner asks from Admin → Marketing; everything after that is done here.
import { connect, lit } from '../subscription-core.mjs';
import { customerTarget, fail } from './shared.mjs';
import {
  createInvoice,
  listInvoices,
  markPaid,
  sendInvoice,
  sendMail,
  billingSettings,
  emailReady,
} from '../../../console/server/lib/invoices.mjs';
import { pack } from '../../../console/server/lib/marketingpack.mjs';

const ASK = {
  requested: 'Send invoice',
  invoiced: 'Payment received',
  paid: 'Ads started',
  running: 'Finish with results',
};

// The tests swap `opener.connect` for a small database of their own.
export const opener = { connect };

async function withStore(rec, fn) {
  const conn = await opener.connect(customerTarget(rec));
  try {
    return await fn(conn);
  } finally {
    await conn.close();
  }
}
const missing = (error) => /no such table|does not exist/i.test(String(error.message));
const row = async (conn, id) => {
  const found = (
    await conn.rows(`SELECT * FROM marketing_requests WHERE id = ${lit(String(id))}`)
  )[0];
  if (!found) fail('That marketing request was not found.');
  return found;
};
const setStatus = (conn, id, status, extra = '') =>
  conn.exec(
    `UPDATE marketing_requests SET status = ${lit(status)}, updated_at = ${lit(new Date().toISOString())}${extra} WHERE id = ${lit(String(id))};`,
  );

// An invoice marked paid in Billing moves the store's request on, so the store's admin shows "Paid" without anyone opening this store.
export async function syncMarketingPaid(rec) {
  return withStore(rec, async (conn) => {
    let rows;
    try {
      rows = await conn.rows(
        "SELECT id, invoice_no FROM marketing_requests WHERE status = 'invoiced'",
      );
    } catch (error) {
      if (missing(error)) return { moved: 0 };
      throw error;
    }
    const invoices = listInvoices();
    let moved = 0;
    for (const request of rows)
      if (invoices.find((item) => item.no === request.invoice_no)?.status === 'paid') {
        await setStatus(conn, request.id, 'paid', `, paid_at = ${lit(new Date().toISOString())}`);
        moved += 1;
      }
    return { moved };
  });
}

// All requests of the store, each with what to do next, a ready campaign, and (once running) the store's orders in those days.
export async function marketing(rec) {
  return withStore(rec, async (conn) => {
    let rows;
    try {
      rows = await conn.rows('SELECT * FROM marketing_requests ORDER BY created_at DESC LIMIT 50');
    } catch (error) {
      if (missing(error)) return { requests: [], needsUpdate: true };
      throw error;
    }
    const invoices = listInvoices();
    const out = [];
    for (const request of rows) {
      // paid from the Billing screen? move on by itself
      if (
        request.status === 'invoiced' &&
        invoices.find((item) => item.no === request.invoice_no)?.status === 'paid'
      ) {
        await setStatus(conn, request.id, 'paid', `, paid_at = ${lit(new Date().toISOString())}`);
        request.status = 'paid';
      }
      const open = ['requested', 'invoiced', 'paid', 'running'].includes(request.status);
      const item =
        open && request.target_kind === 'product'
          ? (
              await conn
                .rows(
                  `SELECT name, slug, price, images FROM products WHERE id = ${lit(request.target_id)}`,
                )
                .catch(() => [])
            )[0]
          : null;
      const picture = item?.images ? JSON.parse(item.images || '[]')[0] || '' : '';
      const shaped = {
        ...request,
        platforms: request.platforms.split(',').filter(Boolean),
        total: request.budget + request.fee,
        results: request.results ? JSON.parse(request.results) : null,
      };
      out.push({
        ...shaped,
        next: ASK[request.status] || '',
        pack: open
          ? pack(
              shaped,
              { name: rec.name, url: rec.url || '' },
              item && { ...item, image: picture },
            )
          : null,
        sales:
          request.status === 'running' || request.status === 'paid'
            ? await salesSince(conn, request.started_at || request.paid_at)
            : null,
      });
    }
    return { requests: out, needsUpdate: false };
  });
}

// All orders the store took since `from` (not only the ones from ads: the ad tools do not report to the store).
async function salesSince(conn, from) {
  if (!from) return null;
  const sold = (
    await conn
      .rows(
        `SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS sum FROM orders WHERE created_at >= ${lit(from)} AND status != 'cancelled'`,
      )
      .catch(() => [])
  )[0];
  return sold ? { orders: Number(sold.n), revenue: Number(sold.sum) } : null;
}

export async function sendMarketingInvoice(rec, id) {
  return withStore(rec, async (conn) => {
    const request = await row(conn, id);
    if (request.status !== 'requested') fail('This request already has an invoice.');
    if (!rec.adminEmail) fail('This store has no owner email to send the invoice to.');
    const where = request.platforms.split(',').join(', ');
    const invoice = await createInvoice({
      slug: rec.slug,
      billToName: rec.billing?.name || rec.name,
      billToEmail: rec.billing?.email || rec.adminEmail,
      description: `Ads for ${request.target_name} on ${where}, ${request.days} days: ad budget ${request.budget.toLocaleString('en-PK')} + service fee ${request.fee.toLocaleString('en-PK')}`,
      amount: request.budget + request.fee,
      months: 0,
      dueDays: 7,
      note: 'The ads start after this invoice is paid.',
    });
    try {
      await sendInvoice(invoice.id);
    } catch (error) {
      fail(
        `${error.message}\nThe invoice ${invoice.no} was made. Send it from Billing, then come back.`,
      );
    }
    await setStatus(conn, id, 'invoiced', `, invoice_no = ${lit(invoice.no)}`);
    return { invoice: invoice.no };
  });
}

export async function marketingPaid(rec, id, details = {}) {
  return withStore(rec, async (conn) => {
    const request = await row(conn, id);
    if (request.status !== 'invoiced') fail('This request is not waiting for payment.');
    const invoice = listInvoices().find((item) => item.no === request.invoice_no);
    if (invoice && invoice.status !== 'paid')
      await markPaid(invoice.id, {
        method: details.method,
        reference: details.reference,
        extend: false,
        sendReceipt: true,
      });
    await setStatus(conn, id, 'paid', `, paid_at = ${lit(new Date().toISOString())}`);
    return { ok: true };
  });
}

const tell = async (rec, subject, text) => {
  if (!emailReady(billingSettings()) || !rec.adminEmail) return false;
  try {
    await sendMail({
      to: rec.adminEmail,
      subject,
      text,
      html: `<p>${text.replace(/\n\n/g, '</p><p>')}</p>`,
    });
    return true;
  } catch {
    return false;
  }
};

export async function marketingStarted(rec, id) {
  return withStore(rec, async (conn) => {
    const request = await row(conn, id);
    if (request.status !== 'paid') fail('The ads can start after the payment is noted.');
    await setStatus(conn, id, 'running', `, started_at = ${lit(new Date().toISOString())}`);
    const emailed = await tell(
      rec,
      `Your ads for ${request.target_name} have started`,
      `Your ads for ${request.target_name} are now running on ${request.platforms.split(',').join(', ')} for ${request.days} days.\n\nWe will email you and show the results in Admin → Marketing when they end.`,
    );
    return { emailed };
  });
}

const num = (value, name) => {
  const out = Math.round(Number(value));
  if (!(out >= 0)) fail(`${name} must be a number, 0 or more.`);
  return out;
};
export async function marketingFinished(rec, id, input = {}) {
  return withStore(rec, async (conn) => {
    const request = await row(conn, id);
    if (request.status !== 'running') fail('Only ads that are running can be finished.');
    const results = {
      spent: num(input.spent, 'Spent on ads'),
      reach: num(input.reach, 'People reached'),
      clicks: num(input.clicks, 'Visits'),
      orders: num(input.orders, 'Orders'),
      revenue: num(input.revenue, 'Sales'),
      note: String(input.note || '')
        .trim()
        .slice(0, 300),
    };
    if (results.spent > request.budget)
      fail(`The spend is more than the ad budget (${request.budget.toLocaleString('en-PK')}).`);
    await setStatus(
      conn,
      id,
      'finished',
      `, finished_at = ${lit(new Date().toISOString())}, results = ${lit(JSON.stringify(results))}`,
    );
    const emailed = await tell(
      rec,
      `Results of your ads for ${request.target_name}`,
      `Your ads have finished.\n\nSpent on ads: ${results.spent.toLocaleString('en-PK')}\nPeople reached: ${results.reach.toLocaleString('en-PK')}\nVisits to your store: ${results.clicks.toLocaleString('en-PK')}\nOrders: ${results.orders.toLocaleString('en-PK')}\nSales: ${results.revenue.toLocaleString('en-PK')}\n\nSee it in Admin → Marketing. To run more ads, press Ask for ads there.`,
    );
    return { emailed };
  });
}
