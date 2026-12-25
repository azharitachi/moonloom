// Manage a customer's subscription (manual renewal; nothing renews by itself).
//
//   node scripts/subscription.mjs status  "Acme"
//   node scripts/subscription.mjs extend  "Acme" --months=12       add time (from today if already over, else from the current end)
//   node scripts/subscription.mjs set     "Acme" --until=2027-06-30   set the exact end (the end of that day)
//   node scripts/subscription.mjs expire  "Acme"                   end it right now (the shop shows "back soon", the admin is locked)
//   node scripts/subscription.mjs support "Acme" --support-email=help@you.com --support-phone="+92 300 0000000"
//   node scripts/subscription.mjs history "Acme"                   every change made so far
//
// Which customer: the store name, or any part of it ("Acme", "acme traders", "trad"). Also accepted as --customer="Acme".
//   Leave it out and you are asked to pick from a list. The customer's own database is used: nothing else to specify.
// Options
//   --months=12 | --days=30   (extend) how much to add          --until=2027-06-30   (set) the new end date
//   --support-name --support-email --support-phone --support-whatsapp --support-hours="Mon-Sat 10am-7pm"   (support) what customers see
//   --plan="Yearly"           label for your records            --note="paid by bank transfer"   saved in the history
//   --tz=+05:00               time zone for dates (default: Pakistan)       --dry   show the change, do not save       --yes   do not ask
// Without a customer name you can aim at a database directly (used by the tests): --local (default) | --remote | --pg,
//   --config=wrangler.acme.toml, --persist-to=dir (a local D1 kept elsewhere), --db=name, --database-url=...
import { choose, interactive, yes } from './lib/prompt.mjs';
import { findCustomer, listCustomers } from './lib/customers.mjs';
import { helpIfAsked } from './lib/help.mjs';
import {
  changeSubscription,
  customerTarget,
  history as readHistory,
  status as readStatus,
} from './lib/ops/index.mjs';
import {
  describeTarget,
  die,
  parseArgs,
  runCli,
  show,
  supportFromOpts,
  targetFromOpts,
} from './lib/subscription-core.mjs';

helpIfAsked(import.meta.url);

const { positional, opts } = parseArgs();
const COMMANDS = ['status', 'extend', 'set', 'expire', 'support', 'history'];
await runCli(async () => {
  const cmd = positional[0];
  if (!COMMANDS.includes(cmd))
    die(
      `Usage: node scripts/subscription.mjs <${COMMANDS.join(' | ')}> "<store name>" [options]   (add --help for every option)`,
    );
  const tz = opts.tz && opts.tz !== true ? String(opts.tz) : '+05:00';
  for (const item of ['persist-to', 'config', 'database-url', 'db'])
    if (opts[item] === true) die(`Write --${item}=value with an equals sign (no space).`);

  const name =
    (opts.customer && opts.customer !== true ? String(opts.customer) : positional[1]) || '';
  const direct = ['local', 'remote', 'pg', 'config', 'persist-to', 'db', 'database-url'].some(
    (item) => opts[item] !== undefined,
  );
  let rec;
  if (name) rec = await findCustomer(name, { ask: true });
  else if (direct || !listCustomers().length)
    rec = { _target: targetFromOpts(opts) }; // development / tests: a database picked by flags
  else if (interactive()) {
    const all = listCustomers();
    const currentChoose = await choose(
      'Which customer?',
      all.map((item) => ({ label: item.name, hint: item.slug })),
      { back: 'Cancel' },
    );
    if (currentChoose < 0) return;
    rec = all[currentChoose];
  } else die('Say which customer, e.g.  node scripts/subscription.mjs status "Acme"');

  const live = rec._target
    ? rec._target.driver === 'pg' || rec._target.remote
    : rec.remote || rec.driver === 'pg';
  console.log(
    `\n${rec.name ? `Customer: ${rec.name}\n` : ''}Database: ${describeTarget(customerTarget(rec))}\n`,
  );
  const print = (text) => {
    if (!text.managed) {
      console.log('  No subscription set: this store has no time limit.');
      return;
    }
    console.log(`  Customer : ${text.customer || '-'}${text.plan ? `   Plan: ${text.plan}` : ''}`);
    console.log(`  Started  : ${text.startedAt ? show(Date.parse(text.startedAt), tz) : '-'}`);
    console.log(`  Valid to : ${text.text}   ${text.active ? '● ACTIVE' : '○ EXPIRED'}`);
    const { support } = text;
    console.log(
      `  Support  : ${[support.name, support.email, support.phone, support.whatsapp && `WhatsApp ${support.whatsapp}`, support.hours].filter(Boolean).join(' · ') || '(none set)'}`,
    );
  };

  if (cmd === 'status') {
    print(await readStatus(rec));
    return;
  }
  if (cmd === 'history') {
    const rows = await readHistory(rec);
    if (!rows.length) console.log('  Nothing recorded yet.');
    for (const row of rows.reverse())
      console.log(
        `  ${row.at.slice(0, 16).replace('T', ' ')}  ${String(row.action).padEnd(8)} valid to ${row.expires_at ? show(Date.parse(row.expires_at), tz) : '-'}  ${row.note || ''}`,
      );
    return;
  }

  const params = {
    tz,
    plan: opts.plan,
    note: opts.note && opts.note !== true ? String(opts.note) : '',
  };
  if (cmd === 'extend') {
    params.months = opts.months;
    params.days = opts.days;
  }
  if (cmd === 'set') params.until = opts.until;
  if (cmd === 'support') {
    if (!Object.keys(opts).some((key) => key.startsWith('support-')))
      die(
        'Give at least one of --support-name --support-email --support-phone --support-whatsapp --support-hours.',
      );
    const currentSupportFromOpts = supportFromOpts(opts, {});
    for (const item of Object.keys(currentSupportFromOpts))
      if (opts[item.replace(/_/g, '-')] !== undefined) params[item] = currentSupportFromOpts[item];
  }
  const preview = await changeSubscription(rec, cmd, { ...params, dry: true });
  if (cmd !== 'support') {
    console.log('Before:');
    print(preview.before);
    console.log('\nAfter:');
  } else console.log('After:');
  print(preview.after);
  if (opts.dry) {
    console.log('\n(dry run: nothing was changed)\n');
    return;
  }
  if (live && !opts.yes && !(await yes('\nApply this change to the LIVE store?', false))) {
    console.log('Cancelled.\n');
    return;
  }
  await changeSubscription(rec, cmd, params, (line) => console.log(`\n✓ ${line}\n`));
});
process.exit(0);
