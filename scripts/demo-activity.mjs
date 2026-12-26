// Fills a store that has the full-store workbook imported with real activity, so every login has something to show:
//   shoppers (orders in every status, returns, prescriptions) · couriers (PostEx, TCS, Leopards in Practice mode with parcels in every state) · cashiers (shifts, sales, refunds) · warehouses and branch stock.
// It talks to the store over HTTP, exactly like the apps do.
//   node scripts/demo-activity.mjs --url=http://localhost:8787 [--admin-email=… --admin-password=…] [--again]
import { loadContext } from './demo/catalogue.mjs';
import { DEMO_MAIL, makeClient, makeReport, must } from './demo/lib.mjs';
import { runBrowsing } from './demo/browsing.mjs';
import { runCouriers } from './demo/couriers.mjs';
import { runShop } from './demo/shop.mjs';
import { runStock } from './demo/stock.mjs';
import { runTill } from './demo/till.mjs';

const arg = (key, data) =>
  process.argv.find((item) => item.startsWith(`--${key}=`))?.slice(key.length + 3) ?? data;
const asked = arg('url', process.env.STORE_URL);
// Where is the store? An explicit --url wins; otherwise try where `wrangler dev` (8787) and the web dev server (5173) listen.
const alive = async (user) => {
  try {
    return (
      await fetch(`${user}/api/app-token`, {
        method: 'POST',
        headers: { origin: user },
        signal: AbortSignal.timeout(4000),
      })
    ).ok;
  } catch {
    return false;
  }
};
let base = asked?.replace(/\/$/, '');
if (!base)
  for (const item of ['http://localhost:8787', 'http://localhost:5173'])
    if (await alive(item)) base = item;

const email = arg('admin-email', process.env.ADMIN_EMAIL || 'admin@moonloom.pk');
const password = arg('admin-password', process.env.ADMIN_PASSWORD || 'ChangeMe123!');

if (!base || !(await alive(base))) {
  console.error(
    `\nCannot reach the store${base ? ` at ${base}` : ''}.\nStart it first (wrangler dev in another terminal, it listens on http://localhost:8787), or pass the address:\n  node scripts/demo-activity.mjs --url=http://localhost:PORT\n`,
  );
  process.exit(1);
}
const client = makeClient(base);
const report = makeReport();
try {
  const token = await client.login(email, password);
  if (!token)
    throw new Error(
      `Could not sign in as ${email} at ${base}. Pass --admin-email and --admin-password.`,
    );
  const admin = client.as(token);
  const ctx = await loadContext(admin);
  const seen = must(await admin('GET', '/admin/customers'), 'customers').items.some(
    (item) => item.email === `sara.khan${DEMO_MAIL}`,
  );
  if (seen && !process.argv.includes('--again'))
    throw new Error('The demo activity is already here. Add --again to add it a second time.');
  console.log(`Demo activity for ${base}`);
  await runShop({ client, admin, ctx, R: report });
  await runBrowsing({ client, ctx, R: report });
  await runCouriers({ client, admin, ctx, R: report });
  await runTill({ client, ctx, R: report });
  await runStock({ client, admin, ctx, R: report });
} catch (error) {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
}
const { done, failed, skipped } = report.out;
console.log(`\n${done} steps done, ${failed} failed, ${skipped} skipped.`);
if (failed || process.exitCode) process.exitCode = 1;
else console.log('Sign-ins are on the "Demo logins" sheet of full-store.xlsx.');
