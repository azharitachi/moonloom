// Everything about your customers' stores, by store name. Run it with no options for a menu.
//
//   node scripts/customer.mjs                       menu (list, onboard, renew, update, reset password...)
//   node scripts/customer.mjs list                  every customer and how long they are paid up
//   node scripts/customer.mjs update "Acme"         update their database and publish the latest version of the app
//   node scripts/customer.mjs rollback "Acme" [--database]   undo the last update (shop code; --database also restores the database to before it, losing newer orders)
//   node scripts/customer.mjs update-all            the same for every customer
//   node scripts/customer.mjs migrate "Acme"        update only their database (safe, nothing is deleted)
//   node scripts/customer.mjs reset-password "Acme" [--email=owner@acme.pk]   make a new admin password (shown once)
//   node scripts/customer.mjs env "Acme"                         show this store's settings (secret values are never shown)
//   node scripts/customer.mjs delete "Acme"                     delete the store and everything made for it (database, photos, shop, address, keys). Asks you to type the name; --yes skips that, --force forgets it even if something online could not be removed
//   node scripts/customer.mjs integrations "Acme" [--couriers=on|off] [--courier-list=postex,tcs] [--payments=on|off]   courier booking and JazzCash
//   node scripts/customer.mjs rx "Acme" [--on | --off]                  prescriptions for pharmacies (products flagged, pharmacist approves)
//   node scripts/customer.mjs inbox "Acme" [--on | --off] [--days=30]     messages between shoppers and staff (closed conversations are deleted after --days)
//   node scripts/customer.mjs team "Acme" [--on --max=5 | --off]        staff logins for the admin with their own permissions; --max = staff (0 = no limit)
//   node scripts/customer.mjs pos "Acme" [--on --max=5 | --off]         the till (POS) for stores with branches; --max = cashiers (0 = no limit)
//   node scripts/customer.mjs tax "Acme" [--mode=provincial --province=punjab | --mode=federal | --mode=none] [--rate=16]   sales tax (province: punjab, sindh, kpk, balochistan, ict)
//   node scripts/customer.mjs branches "Acme" [--on --max=5 | --off]   physical stores: delivery from / pickup at the nearest branch (0 = no limit)
//   node scripts/customer.mjs limits "Acme" [--max-products=200 --max-categories=30 --max-promotions=10 --max-requests-per-day=20000]   show or change what the store may hold (0 = unlimited)
//   node scripts/customer.mjs go-live "Acme"                    move a practice store to Cloudflare: copies everything, publishes, retires the local copy
//                                                         add  --to=pg --database-url=postgres://…  (or  --to=pg --neon  to create it on Neon) to keep the data in Postgres instead of D1
//   node scripts/customer.mjs env "Acme" set NAME VALUE [--secret]   set one (use --secret for keys and passwords)
//   node scripts/customer.mjs env "Acme" unset NAME               remove one
//   node scripts/customer.mjs open "Acme"           open their store in the browser
//   node scripts/customer.mjs address "Acme" [--sub=shop]    give a live store its own address under your domain (saved in the Console's Setup) + Turnstile human verification
//   node scripts/customer.mjs setup                 check this computer is ready (Node, Cloudflare login)
// Renewals have their own command:  node scripts/subscription.mjs extend "Acme" --months=12
// A store name can be partial ("acme", "trad"). Prefer clicking? Run:  node console/server/index.mjs
import { spawn } from 'node:child_process';
import { ask, choose, closePrompt, interactive, pause, yes } from './lib/prompt.mjs';
import { appVersion, findCustomer, listCustomers, loadSettings } from './lib/customers.mjs';
import { helpIfAsked } from './lib/help.mjs';
import {
  changeEnv,
  changeBranches,
  changeTax,
  changeWarehouses,
  changePos,
  changeTeam,
  changeRx,
  changeInbox,
  changeIntegrations,
  changeLimits,
  connectCloudflare,
  deletePlan,
  deleteStore,
  deploy,
  rollback,
  goLive,
  setupAddress,
  envView,
  migrate,
  resetAdminPassword,
  setupCheck,
  status,
  onboard,
} from './lib/ops/index.mjs';
import { die, parseArgs, runCli } from './lib/subscription-core.mjs';
import { guidedOnboard } from './lib/guided.mjs';

helpIfAsked(import.meta.url);

const { positional, opts } = parseArgs();
const say = (row) => console.log(`  ${row}`);

async function line(rec) {
  let text;
  try {
    text = await status(rec);
  } catch (error) {
    return `${rec.name.padEnd(28)} ! cannot read (${String(error.message).split('\n')[0].slice(0, 60)})`;
  }
  const state = !text.managed
    ? 'no limit'
    : text.active
      ? `● ${text.daysLeft} days left`
      : '○ EXPIRED';
  const old = rec.version && rec.version !== appVersion() ? '   (needs update)' : '';
  return `${rec.name.padEnd(28)} ${state.padEnd(16)} ${text.managed ? text.text : ''}${old}`;
}
const open = (url) =>
  spawn(
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open',
    process.platform === 'win32' ? ['/c', 'start', '', url] : [url],
    { stdio: 'ignore', detached: true },
  ).unref();

async function act(cmd, name) {
  if (cmd === 'list') {
    const all = listCustomers();
    if (!all.length) say('No customers yet.');
    for (const item of all) console.log(`  ${await line(item)}`);
    return;
  }
  if (cmd === 'setup') {
    for (const item of await setupCheck()) {
      console.log(
        `  ${item.ok ? '✓' : '✗'} ${item.label}${item.detail ? `  (${item.detail})` : ''}`,
      );
      if (!item.ok) console.log(`      ${item.fix}`);
    }
    if (
      !(await setupCheck()).find((item) => item.id === 'cloudflare').ok &&
      interactive() &&
      (await yes('\nConnect Cloudflare now?', true))
    )
      await connectCloudflare(say);
    return;
  }
  if (cmd === 'update-all') {
    for (const item of listCustomers()) {
      console.log(`\n▸ ${item.name}`);
      try {
        await deploy(item, say);
      } catch (error) {
        say(`✗ ${error.message}`);
      }
    }
    return;
  }
  const rec = await findCustomer(name || '', { ask: true });
  console.log(`\n${rec.name}\n`);
  if (cmd === 'update') await deploy(rec, say);
  else if (cmd === 'rollback') await rollback(rec, { database: !!opts.database }, say);
  else if (cmd === 'limits') {
    const object = {
      maxProducts: opts['max-products'],
      maxCategories: opts['max-categories'],
      maxPromotions: opts['max-promotions'],
      maxRequestsPerDay: opts['max-requests-per-day'],
    };
    if (Object.values(object).every((value) => value === undefined)) {
      const st = await status(rec);
      if (!st.limits)
        say(
          'No limits are set: the store can hold as many as it likes. Set them with --max-products= --max-categories= --max-promotions=',
        );
      else
        for (const [key, item, user] of [
          ['maxProducts', 'products', 'products'],
          ['maxCategories', 'categories', 'categories'],
          ['maxPromotions', 'promotions', 'promotions'],
        ])
          say(`${item.padEnd(11)} ${st.usage?.[user] ?? '?'} of ${st.limits[key] || 'unlimited'}`);
      if (st.requests)
        say(
          `${'requests'.padEnd(11)} ${st.requests.today} today of ${st.requests.max || 'unlimited'} a day`,
        );
    } else
      await changeLimits(
        rec,
        Object.fromEntries(
          Object.entries(object).map(([key, value]) => [key, value === true ? undefined : value]),
        ),
        say,
      );
  } else if (cmd === 'branches') {
    if (opts.on || opts.off || opts.max !== undefined) {
      await changeBranches(
        rec,
        {
          ...(opts.on ? { enabled: true } : {}),
          ...(opts.off ? { enabled: false } : {}),
          ...(opts.max !== undefined && opts.max !== true ? { max: opts.max } : {}),
        },
        say,
      );
    } else {
      const st = await status(rec);
      say(
        st.branches?.enabled
          ? `Branches are ON (${st.usage?.branches ?? '?'} of ${st.branches.max || 'unlimited'}).`
          : 'Branches are OFF: an online-only store. Turn on with --on [--max=5].',
      );
    }
  } else if (cmd === 'tax') {
    if (opts.mode !== undefined || opts.province !== undefined || opts.rate !== undefined) {
      await changeTax(
        rec,
        {
          ...(opts.mode && opts.mode !== true ? { mode: opts.mode } : {}),
          ...(opts.province && opts.province !== true ? { province: opts.province } : {}),
          ...(opts.rate !== undefined && opts.rate !== true ? { rate: opts.rate } : {}),
        },
        say,
      );
    } else {
      const st = await status(rec);
      const text = st.tax || { mode: 'none' };
      say(
        text.mode === 'none'
          ? 'Sales tax is OFF. Turn on with --mode=federal, or --mode=provincial --province=punjab|sindh|kpk|balochistan|ict.'
          : `Sales tax is ON: ${text.mode}${text.province ? ` (${text.province})` : ''} at ${text.rate}%, prices ${text.includes ? 'include' : 'exclude'} tax.`,
      );
    }
  } else if (cmd === 'pos') {
    if (opts.on || opts.off || opts.max !== undefined) {
      await changePos(
        rec,
        {
          ...(opts.on ? { enabled: true } : {}),
          ...(opts.off ? { enabled: false } : {}),
          ...(opts.max !== undefined && opts.max !== true ? { max: opts.max } : {}),
        },
        say,
      );
    } else {
      const st = await status(rec);
      say(
        st.pos?.enabled
          ? `The till is ON (${st.usage?.cashiers ?? '?'} of ${st.pos.max || 'unlimited'} cashiers).`
          : 'The till is OFF. Turn on with --on [--max=5] (the store needs branches).',
      );
    }
  } else if (cmd === 'team') {
    if (opts.on || opts.off || opts.max !== undefined) {
      await changeTeam(
        rec,
        {
          ...(opts.on ? { enabled: true } : {}),
          ...(opts.off ? { enabled: false } : {}),
          ...(opts.max !== undefined && opts.max !== true ? { max: opts.max } : {}),
        },
        say,
      );
    } else {
      const st = await status(rec);
      say(
        st.team?.enabled
          ? `The team is ON (${st.usage?.staff ?? '?'} of ${st.team.max || 'unlimited'} staff).`
          : 'The team is OFF. Turn on with --on [--max=5].',
      );
    }
  } else if (cmd === 'warehouses') {
    if (opts.on || opts.off || opts.max !== undefined) {
      await changeWarehouses(
        rec,
        {
          ...(opts.on ? { enabled: true } : {}),
          ...(opts.off ? { enabled: false } : {}),
          ...(opts.max !== undefined && opts.max !== true ? { max: opts.max } : {}),
        },
        say,
      );
    } else {
      const st = await status(rec);
      say(
        st.warehouses?.enabled
          ? `Warehouses are ON (${st.usage?.warehouses ?? '?'} of ${st.warehouses.max || 'unlimited'}).`
          : 'Warehouses are OFF. Turn on with --on [--max=3] (the store needs branches).',
      );
    }
  } else if (cmd === 'integrations') {
    const ask = {};
    if (opts.couriers !== undefined) ask.couriers = opts.couriers;
    if (opts['courier-list'] !== undefined) ask.courierList = opts['courier-list'];
    if (opts.payments !== undefined) ask.payments = opts.payments;
    if (Object.keys(ask).length) await changeIntegrations(rec, ask, say);
    else {
      const { integrations } = await status(rec);
      say(
        `Couriers: ${integrations?.couriers ? `ON (${integrations.allowed.join(', ')})` : 'manual'}. Online payments (JazzCash): ${integrations?.payments ? 'ON' : 'OFF'}.`,
      );
    }
  } else if (cmd === 'inbox') {
    const ask = {};
    if (opts.on || opts.off) ask.enabled = !!opts.on && !opts.off;
    if (opts.days !== undefined) ask.retentionDays = opts.days;
    if (Object.keys(ask).length) await changeInbox(rec, ask, say);
    else {
      const st = await status(rec);
      say(
        st.inbox?.enabled
          ? `Messages are ON (closed conversations kept ${st.inbox.retentionDays} days).`
          : 'Messages are OFF. Turn on with --on [--days=30].',
      );
    }
  } else if (cmd === 'rx') {
    if (opts.on || opts.off) await changeRx(rec, { enabled: !!opts.on && !opts.off }, say);
    else {
      const st = await status(rec);
      say(
        st.rx?.enabled
          ? 'Prescriptions are ON.'
          : 'Prescriptions are OFF. Turn on with --on (for pharmacies).',
      );
    }
  } else if (cmd === 'delete') {
    const plan = deletePlan(rec);
    console.log('This permanently deletes:');
    for (const item of plan.items) console.log(`  - ${item}`);
    for (const keep of plan.keeps) console.log(`  (kept) ${keep}`);
    if (!opts.yes) {
      if (!interactive()) die('Add --yes to confirm. This cannot be undone.');
      const typed = await ask(`\nType the store name (${rec.name}) to confirm`);
      if (String(typed).trim().toLowerCase() !== rec.name.toLowerCase())
        die('Not confirmed. Nothing was deleted.');
    }
    await deleteStore(rec, say, { force: !!opts.force });
  } else if (cmd === 'go-live') {
    if (rec.remote || rec.driver === 'pg') die('This store is already live.');
    let to = opts.to === 'pg' || opts.to === 'postgres' ? 'pg' : opts.to === 'd1' ? 'd1' : '';
    let databaseUrl =
      opts['database-url'] && opts['database-url'] !== true ? String(opts['database-url']) : '';
    if (!to && interactive()) {
      const pick = await choose(
        'Where should the live data be kept?',
        [
          { label: 'Cloudflare D1', hint: '(simplest: nothing else to set up)' },
          { label: 'Postgres', hint: '(your own database, e.g. Neon)' },
        ],
        { back: 'Cancel' },
      );
      if (pick === -1) return;
      to = pick === 1 ? 'pg' : 'd1';
    }
    to ||= databaseUrl || opts.neon ? 'pg' : 'd1';
    const st = loadSettings();
    const neonReady = !!(st.neonKey && st.neonProject);
    let neon = !!opts.neon;
    if (to === 'pg' && !databaseUrl && !neon && neonReady && interactive())
      neon =
        (await choose(
          'Which Postgres database?',
          [
            { label: `Create one on Neon for me`, hint: `(project "${st.neonProject}")` },
            { label: 'I have a connection string' },
          ],
          { back: 'Cancel' },
        )) === 0;
    if (neon && !neonReady)
      die('Save the Neon API key and project name first (node console/server/index.mjs → Setup).');
    if (to === 'pg' && !databaseUrl && !neon && interactive())
      databaseUrl = await ask('Paste the Postgres connection string (postgres://…)');
    if (to === 'pg' && !databaseUrl && !neon)
      die(
        'Give the Postgres connection string:  --database-url=postgres://user:password@host/database',
      );
    if (
      interactive() &&
      !(await yes(
        `Move ${rec.name} to Cloudflare${to === 'pg' ? ' with a Postgres database' : ''}? Its data is copied and the practice copy is retired.`,
        true,
      ))
    )
      return;
    await goLive(rec, say, { to, databaseUrl, neon });
  } else if (cmd === 'address')
    await setupAddress(rec, say, { sub: opts.sub && opts.sub !== true ? String(opts.sub) : '' });
  else if (cmd === 'migrate') await migrate(rec, say);
  else if (cmd === 'reset-password') {
    const currentResetAdminPassword = await resetAdminPassword(
      rec,
      say,
      opts.email && opts.email !== true ? String(opts.email) : '',
    );
    say(
      `Login: ${currentResetAdminPassword.email}   New password: ${currentResetAdminPassword.password}   (shown only now)`,
    );
  } else if (cmd === 'env') {
    const [sub, key, value] = positional.slice(2);
    if (!sub) {
      const currentEnvView = envView(rec);
      for (const item of currentEnvView.items)
        say(
          `${item.name.padEnd(22)} ${item.secret ? (item.isSet ? '(secret, set)' : '-') : item.value || (item.fallback ? `- (default ${item.fallback})` : '-')}`,
        );
      for (const item of currentEnvView.custom)
        say(`${item.name.padEnd(22)} ${item.secret ? '(secret, set)' : item.value}`);
      return;
    }
    if (sub === 'set') {
      if (!key || value === undefined) die('Usage: env "Store" set NAME VALUE [--secret]');
      await changeEnv(rec, [{ name: key, value, secret: !!opts.secret }], say);
    } else if (sub === 'unset') {
      if (!key) die('Usage: env "Store" unset NAME');
      await changeEnv(rec, [{ name: key, value: null, secret: !!opts.secret }], say);
    } else die('Use: env "Store" [set NAME VALUE | unset NAME]');
  } else if (cmd === 'open') {
    if (!rec.url) die('This store has no web address yet (practice store, or not published).');
    open(rec.url);
    say(rec.url);
  } else die(`Unknown command "${cmd}". Run with --help to see them.`);
}

async function menu() {
  for (;;) {
    const currentChoose = await choose(
      'What would you like to do?',
      [
        { label: 'See all customers' },
        { label: 'Onboard a new customer' },
        { label: 'Renew a subscription' },
        { label: "Update a customer's store to the latest version" },
        { label: 'Update ALL customers' },
        { label: "Reset a customer's admin password" },
        { label: 'Check this computer is ready (Cloudflare login)' },
      ],
      { back: 'Quit' },
    );
    if (currentChoose < 0) return;
    try {
      if (currentChoose === 0) await act('list');
      else if (currentChoose === 1) {
        const currentGuidedOnboard = await guidedOnboard();
        if (currentGuidedOnboard) {
          const currentOnboard = await onboard(currentGuidedOnboard, say);
          console.log(
            `\n  ✓ ${currentOnboard.name}: login ${currentOnboard.adminEmail} / ${currentOnboard.password}  (shown once). Valid until ${currentOnboard.validUntilText}`,
          );
        }
      } else if (currentChoose === 2) {
        const rec = await pick('Renew which customer?');
        if (!rec) continue;
        const object = await choose(
          'Add how much time?',
          [
            { label: '1 month' },
            { label: '3 months' },
            { label: '6 months' },
            { label: '12 months' },
          ],
          { back: 'Cancel' },
        );
        if (object >= 0) {
          const { changeSubscription } = await import('./lib/ops/index.mjs');
          const currentChangeSubscription = await changeSubscription(
            rec,
            'extend',
            { months: [1, 3, 6, 12][object] },
            say,
          );
          say(`Now valid until ${currentChangeSubscription.after.text}`);
        }
      } else if (currentChoose === 3) {
        const rec = await pick('Update which customer?');
        if (rec) await deploy(rec, say);
      } else if (currentChoose === 4) await act('update-all');
      else if (currentChoose === 5) {
        const rec = await pick('Reset the password for which customer?');
        if (rec) await act('reset-password', rec.slug);
      } else if (currentChoose === 6) await act('setup');
    } catch (error) {
      say(`✗ ${error.message}`);
    }
    await pause();
  }
}
async function pick(title) {
  const all = listCustomers();
  if (!all.length) {
    say('No customers yet.');
    return null;
  }
  const currentChoose = await choose(
    title,
    all.map((item) => ({ label: item.name })),
    { back: 'Back' },
  );
  return currentChoose < 0 ? null : all[currentChoose];
}

await runCli(async () => {
  const cmd = positional[0];
  if (!cmd) {
    if (!interactive()) die('Run in a terminal for the menu, or give a command (see --help).');
    await menu();
    closePrompt();
    return;
  }
  await act(cmd, positional[1]);
});
process.exit(0);
