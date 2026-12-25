// Question-and-answer mode for people who do not want to type options: plain numbered menus.
import { ask, choose, yes } from './prompt.mjs';
import { loadSettings } from './customers.mjs';
import { presets } from './ops/index.mjs';

export async function guidedOnboard() {
  const settings = loadSettings();
  console.log(
    '\nNew customer. Answer the questions; press Enter to accept the suggestion in [brackets].\n',
  );
  const object = {};
  object.name = await ask('Store name (e.g. Acme Traders)');
  object.adminEmail = await ask("Customer's admin email");
  object.adminName = await ask("Customer's name (optional)");
  const lengths = [
    ['3 months', { months: 3 }],
    ['6 months', { months: 6 }],
    ['12 months', { months: 12 }],
    ['24 months', { months: 24 }],
  ];
  const li = await choose(
    'How long is the first subscription?',
    lengths.map(([label]) => ({ label })),
    { back: 'Cancel' },
  );
  if (li < 0) return null;
  Object.assign(object, lengths[li][1]);
  console.log(
    '\nThe plan: how many things this store may have. Enter a number, or 0 for unlimited.',
  );
  for (const [key, item, data] of [
    ['maxProducts', 'products', '100'],
    ['maxCategories', 'categories', '20'],
    ['maxPromotions', 'promotions', '10'],
  ])
    object[key] = await ask(`Maximum ${item}`, data);
  const pr = presets();
  const pi = await choose(
    'What kind of store?',
    pr.map((item) => ({ label: item.name, hint: item.description })),
    { back: 'Cancel' },
  );
  if (pi < 0) return null;
  object.preset = pr[pi].id;
  const where = await choose(
    'Where should it run?',
    [
      {
        label: 'Live on Cloudflare',
        hint: 'the real thing: creates the database and publishes the shop',
      },
      {
        label: 'Practice on this computer',
        hint: 'nothing goes online; good for trying things out',
      },
      {
        label: 'Live, with a Postgres database (Neon)',
        hint: 'you will paste the connection string',
      },
    ],
    { back: 'Cancel' },
  );
  if (where < 0) return null;
  object.live = where === 0;
  object.driver = where === 2 ? 'pg' : 'd1';
  if (where === 2) object.databaseUrl = await ask('Postgres connection string');
  if (!settings.support_email && !settings.support_phone && !settings.support_whatsapp) {
    console.log('\nWhen a subscription ends, the customer sees how to reach YOU.');
    object.support_email = await ask('Your support email', '');
    object.support_phone = await ask('Your support phone', '');
    object.support_whatsapp = await ask('Your support WhatsApp number', '');
  }
  if (!(await yes('\nCreate it now?', true))) return null;
  return object;
}
