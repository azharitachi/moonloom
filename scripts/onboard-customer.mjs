// Sets up a new customer: own database, own admin account, own subscription, own wrangler file, optionally published.
// Easiest: run it with no options and answer the questions, or use the Console:  node console/server/index.mjs
//
//   node scripts/onboard-customer.mjs                      guided: asks everything
//   node scripts/onboard-customer.mjs --name="Acme Traders" --admin-email=owner@acme.pk --months=12 --max-products=100 --max-categories=20 --max-promotions=10 --remote
//
// Required (when not guided)
//   --name=           the shop name (shown in the store and in the admin). The short id is made from it.
//   --admin-email=    the customer's admin login
//   one of --months=12 | --days=30 | --until=2027-01-31     length of the first subscription (a date means the end of that day)
//   --rx                                                  prescriptions for a pharmacy (upload + pharmacist approval)
//   --tax=federal|provincial [--province=punjab|sindh|kpk|balochistan|ict] [--tax-rate=16]   sales tax (leave out for none)
//   --restaurant                                          a menu instead of stock
//   --appointments                                        services booked at a time with a person (salons, spas)
//   --slots                                               delivery and pickup time windows at checkout
//   --team [--max-staff=5]                                staff logins for the admin
//   --inbox                                               the Messages inbox
//   --whatsapp                                            WhatsApp order messages (add credits later)
//   --pos [--max-cashiers=5]                              the till at the counters (needs --branches)
//   --warehouses [--max-warehouses=2]                      warehouses and the stock ledger (needs --branches)
//   --fbr [--fbr-mode=mock|sandbox|production]             FBR digital invoicing for the till (needs --pos, not for provincial tax)
//   --max-requests-per-day=20000                           optional daily cap on shopper traffic (0 / leave out = no cap)
//   --branches [--max-branches=5]                           physical stores (delivery from / pickup at the nearest branch). Leave out for an online-only store.
//   --max-products= --max-categories= --max-promotions=     the store's plan: how many it may have (a number, or 0 / unlimited). All three are required.
// Optional
//   --admin-password=   (default: a random one, shown once)       --admin-name="Owner Name"
//   --preset=general    look of the empty store: general | fashion | electronics | beauty | luxury
//   --plan="Yearly"     label for your records        --starts=2026-11-20 (default today)        --tz=+05:00
//   --support-name --support-email --support-phone --support-whatsapp --support-hours="Mon-Sat 10am-7pm"
//                       who the customer contacts when the subscription ends (defaults: Console/Setup settings, or SUPPORT_* in .dev.vars)
// Where
//   (nothing)           practice store on this computer (the local D1 `wrangler dev` uses): nothing goes online
//   --remote            live on Cloudflare: creates the D1 database and photo bucket, sets a unique security key
//   --pg                Postgres instead of D1: --database-url=postgres://...  (kept in customers/<id>.secret, never printed)
//   --no-deploy         set everything up but do not publish yet (live stores are published at the end by default)
//   --dry               show the plan and change nothing       --yes   do not ask
import { closePrompt, interactive, yes } from './lib/prompt.mjs';
import { helpIfAsked } from './lib/help.mjs';
import { slugify } from './lib/customers.mjs';
import { onboard } from './lib/ops/index.mjs';
import { die, parseArgs, runCli } from './lib/subscription-core.mjs';
import { guidedOnboard } from './lib/guided.mjs';

helpIfAsked(import.meta.url);

const { opts } = parseArgs();
const str = (key) => (opts[key] !== undefined && opts[key] !== true ? String(opts[key]) : '');
await runCli(async () => {
  let product;
  if (!opts.name && !opts['admin-email'] && interactive()) product = await guidedOnboard();
  else {
    if (!opts.name || !opts['admin-email'])
      die(
        'Required: --name="Shop name" --admin-email=owner@example.com, a period (--months=12) and the limits (--max-products=100 --max-categories=20 --max-promotions=10, or 0 for unlimited). Or run with no options to be guided.',
      );
    product = {
      name: str('name'),
      adminEmail: str('admin-email'),
      adminName: str('admin-name'),
      adminPassword: str('admin-password'),
      preset: str('preset') || 'general',
      plan: str('plan'),
      starts: str('starts'),
      tz: str('tz') || undefined,
      months: str('months') || undefined,
      days: str('days') || undefined,
      until: str('until') || undefined,
      branches: !!opts.branches,
      maxBranches: str('max-branches'),
      pos: !!opts.pos,
      rx: !!opts.rx,
      restaurant: !!opts.restaurant,
      appointments: !!opts.appointments,
      slots: !!opts.slots,
      team: !!opts.team,
      maxStaff: str('max-staff'),
      inbox: !!opts.inbox,
      whatsapp: !!opts.whatsapp,
      taxMode: str('tax'),
      taxProvince: str('province'),
      taxRate: str('tax-rate'),
      maxCashiers: str('max-cashiers'),
      maxProducts: str('max-products'),
      maxCategories: str('max-categories'),
      maxPromotions: str('max-promotions'),
      maxRequestsPerDay: str('max-requests-per-day'),
      warehouses: !!opts.warehouses,
      maxWarehouses: str('max-warehouses'),
      fbr: !!opts.fbr,
      fbrMode: str('fbr-mode') || undefined,
      live: !!opts.remote,
      driver: opts.pg ? 'pg' : 'd1',
      databaseUrl: str('database-url'),
      publish: opts['no-deploy'] ? false : undefined,
    };
    for (const item of ['name', 'email', 'phone', 'whatsapp', 'hours'])
      if (opts[`support-${item}`] !== undefined)
        product[`support_${item}`] = str(`support-${item}`);
  }
  if (!product) return;
  console.log(
    `\nSet up "${product.name}"  (id: ${slugify(product.name)})   ${product.driver === 'pg' ? 'Postgres' : product.live ? 'LIVE on Cloudflare' : 'practice on this computer'}`,
  );
  if (opts.dry) {
    console.log('(dry run: nothing was changed)\n');
    return;
  }
  if (
    (product.live || product.driver === 'pg') &&
    !opts.yes &&
    interactive() &&
    !(await yes('This creates real resources. Continue?', true))
  ) {
    console.log('Cancelled.');
    return;
  }
  const currentOnboard = await onboard(product, (line) => console.log(`  ${line}`));
  console.log(`
✓ ${currentOnboard.name} is set up.

  Admin login   : ${currentOnboard.adminEmail}
  Password      : ${currentOnboard.password}${product.adminPassword ? '' : '   (shown only now: send it to the customer and ask them to change it)'}
  Valid until   : ${currentOnboard.validUntilText}
  Limits        : ${['products', 'categories', 'promotions'].map((item, index) => `${currentOnboard.limits[['maxProducts', 'maxCategories', 'maxPromotions'][index]] || 'unlimited'} ${item}`).join(' · ')}
${currentOnboard.url ? `  Store         : ${currentOnboard.url}\n  Admin         : ${currentOnboard.url}/admin\n` : ''}
  Next          : node console/server/index.mjs        (renew, update, reset the password... all from buttons)
`);
  closePrompt();
});
process.exit(0);
