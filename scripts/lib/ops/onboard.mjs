// Setting up a new customer's store from nothing.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as migrations from '../migrations.mjs';
import {
  UserError,
  connect,
  env,
  lit,
  periodFrom,
  root,
  run,
  show,
  relative,
  targetFromOpts,
  writeSubscription,
  LIMIT_KEYS,
  LIMIT_LABELS,
  limitValue,
  writeLimits,
  writePos,
  writeFbr,
  writeTax,
  writeWarehouses,
  writeRx,
  writeRestaurant,
  writeTeam,
  writeSlots,
  writeAppointments,
  writeInbox,
  writeWhatsapp,
  writeIntegrations,
  writeRequestLimit,
  COURIER_CHOICES,
  writeFulfilment,
} from '../subscription-core.mjs';
import {
  listCustomers,
  loadSettings,
  saveCustomer,
  saveDatabaseUrl,
  slugify,
} from '../customers.mjs';
import { PRESETS } from '../../../api/shared/services/siteConfig/presets.js';
import { configFile, fail, localDbId, noop } from './shared.mjs';
import { neonUrlFor } from './database.mjs';
import { findOne, toPostgresToml } from './golive.mjs';
import { why } from './checks.mjs';
import { integrationsFrom, taxFrom } from './features.mjs';
import { buildWeb, deploy } from './publish.mjs';
import { setupAddress } from './domains.mjs';

// ---- onboarding -------------------------------------------------------------------------------------------------
// p: { name, adminEmail, adminName?, adminPassword?, preset?, plan?, months|days|until, starts?, tz?, support_*, live (true = Cloudflare),
//      driver ('d1' | 'pg'), databaseUrl?, publish (default true when live) }
export async function onboard(product, log = noop, { checkOnly = false } = {}) {
  const name = String(product.name || '').trim();
  const adminEmail = String(product.adminEmail || '')
    .trim()
    .toLowerCase();
  if (!name) fail('Please enter the store name.');
  if (name.length > 60) fail('The store name is too long (60 characters at most).');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adminEmail)) fail('The admin email does not look right.');
  const settings = loadSettings();
  const tz = product.tz || settings.tz || '+05:00';
  const slug = (product.slug || slugify(name)).toLowerCase();
  if (!/^[a-z][a-z0-9-]{1,30}$/.test(slug))
    fail('Could not make a short id from that name. Use letters and numbers in the store name.');
  const all = listCustomers();
  if (all.some((item) => item.slug === slug))
    fail(
      `A store called "${all.find((item) => item.slug === slug).name}" already exists here (id "${slug}"). Choose a different name.`,
    );
  const startsMs = product.starts
    ? periodFrom(0, { until: product.starts }, tz) - 86399000
    : Date.now();
  const endMs = periodFrom(startsMs, product, tz);
  if (endMs === null) fail('Choose how long the first subscription lasts.');
  if (endMs <= Date.now()) fail('That subscription would already be over. Check the dates.');
  const limits = {}; // the plan: required, so every store is sold with its limits decided (0 = unlimited)
  for (const limitKey of LIMIT_KEYS) {
    const currentLimitValue = limitValue(product[limitKey], LIMIT_LABELS[limitKey]);
    if (currentLimitValue === null)
      fail(`Set the ${LIMIT_LABELS[limitKey]} limit for this store (a number, or "unlimited").`);
    limits[limitKey] = currentLimitValue;
  }
  const variantsPerProduct = limitValue(product.maxVariants, 'variants per product');
  if (variantsPerProduct !== null) limits.maxVariants = variantsPerProduct;
  const requestsPerDay = limitValue(product.maxRequestsPerDay, 'requests per day') ?? 0;
  // The extras lean on each other: say so now, before anything is created.
  if (product.pos && !product.branches)
    fail('The till needs branches. Turn on branches for this store too.');
  if (product.warehouses && !product.branches)
    fail('Warehouses need branches. Turn on branches for this store too.');
  if (product.fbr && !product.pos)
    fail('FBR invoicing is for the till. Turn on the till for this store too.');
  if (product.fbr && product.taxMode === 'provincial')
    fail(
      'FBR invoicing is for federal sales tax. Choose federal or no tax for this store, or turn FBR off.',
    );
  if (product.fbr && !['mock', 'sandbox', 'production'].includes(product.fbrMode || 'mock'))
    fail('The FBR mode must be mock, sandbox or production.');
  const preset = product.preset || 'general';
  if (!PRESETS.some((currentPreset) => currentPreset.id === preset))
    fail(`Unknown look "${preset}".`);
  const password = product.adminPassword || randomBytes(9).toString('base64url');
  if (password.length < 8) fail('The admin password needs at least 8 characters.');
  const driver = product.driver === 'pg' ? 'pg' : 'd1';
  const live = driver === 'pg' ? true : !!product.live;
  // Only one practice store (one that is not live yet) may exist at a time; the cloud console has none.
  if (!live && process.env.MOONLOOM_CLOUD === '1')
    fail(
      'The online console cannot run practice stores. Choose "Live on Cloudflare" (or Postgres), or set up the practice store with the console on your own computer.',
    );
  if (!live) {
    const practice = all.find((item) => !(item.remote || item.driver === 'pg'));
    if (practice)
      fail(
        `Only one practice store can exist at a time, and "${practice.name}" is already one. Make it live or delete it first, then set up this one.`,
      );
  }
  if (driver === 'pg' && !product.databaseUrl && !product.neon)
    fail('Paste the Postgres connection string, or choose to create it on Neon.');
  const publish = product.publish ?? live;
  const pick = (key, envKey) =>
    product[key] !== undefined ? String(product[key]).trim() : settings[key] || env[envKey] || '';
  const support = {
    support_name: pick('support_name', 'SUPPORT_NAME'),
    support_email: pick('support_email', 'SUPPORT_EMAIL'),
    support_phone: pick('support_phone', 'SUPPORT_PHONE'),
    support_whatsapp: pick('support_whatsapp', 'SUPPORT_WHATSAPP').replace(/\D/g, ''),
    support_hours: pick('support_hours', 'SUPPORT_HOURS'),
  };
  if (!support.support_email && !support.support_phone && !support.support_whatsapp)
    log(
      'Note: no support contact is set, so this customer would see no way to reach you when their subscription ends. You can add one later.',
    );

  if (checkOnly) return { checked: true, slug, name }; // asked only whether this request is acceptable: nothing is made

  const config = configFile(slug);
  let neonInfo = {}; // a database made on Neon is created before anything else is written, so a failure leaves nothing behind here
  if (driver === 'pg' && product.neon) {
    const nd = await neonUrlFor(slug, log);
    product.databaseUrl = nd.url;
    neonInfo = { neonDb: nd.name, neonProjectId: nd.projectId };
    if (!nd.created) log('Note: this database already existed in Neon. It must be empty.');
  }
  const rec = {
    name,
    slug,
    adminEmail,
    preset,
    driver,
    ...(product.neon ? { neon: true } : {}),
    remote: driver === 'd1' && live,
    config,
    onboardedAt: new Date().toISOString(),
    createdBy: String(product.createdBy || '')
      .trim()
      .toLowerCase(),
    createdByRole: ['owner', 'admin', 'manager', 'member'].includes(product.createdByRole)
      ? product.createdByRole
      : '',
    firstPeriodEnds: new Date(endMs).toISOString(),
    url: '',
    version: '',
    secretsSet: false,
    ...support,
  };

  log(
    `Setting up "${name}" (${live ? 'live on Cloudflare' : driver === 'pg' ? 'Postgres' : 'practice, on this computer'})`,
  );
  if (!existsSync(join(root, config))) {
    let toml = readFileSync(join(root, 'wrangler.toml'), 'utf8');
    toml = toml
      .replace(/^name = ".*"/m, `name = "${slug}-store"`)
      .replace(/database_name = ".*"/, `database_name = "${slug}"`)
      .replace(
        /database_id = ".*"/,
        `database_id = "${rec.remote ? 'REPLACE_WITH_YOUR_D1_DATABASE_ID' : localDbId(slug)}"`,
      ) // each practice store needs its own local database file
      .replace(/bucket_name = ".*"/, `bucket_name = "${slug}-media"`)
      .replace(/^DB_DRIVER = ".*"/m, `DB_DRIVER = "${driver === 'pg' ? 'postgres' : 'd1'}"`);
    if (driver === 'pg') toml = toPostgresToml(toml);
    writeFileSync(
      join(root, config),
      `# Generated for ${name}. One file per customer deployment.\n${toml}`,
    );
  }
  if (driver === 'pg') saveDatabaseUrl(slug, product.databaseUrl);

  if (rec.remote) {
    log("Creating the store's database on Cloudflare…");
    try {
      const out = await run('npx', ['wrangler', 'd1', 'create', slug]);
      const id = (out.match(/database_id\s*[=:]\s*"?([0-9a-f-]{36})"?/i) || [])[1];
      if (!id) fail(`Cloudflare did not return a database id:\n${out.slice(-300)}`);
      const item = join(root, config);
      writeFileSync(
        item,
        readFileSync(item, 'utf8').replace(/database_id = ".*"/, `database_id = "${id}"`),
      );
    } catch (error) {
      if (error instanceof UserError) throw error;
      fail(
        `Could not create the database: ${why(error)}\n${process.env.MOONLOOM_CLOUD === '1' ? 'Online, check the access token on the Setup page: it needs D1 (Edit), Workers Scripts (Edit) and Account Settings (Read). If it can see several accounts, fill in the Account ID there too.' : 'Is Cloudflare connected? Open Setup and press "Connect Cloudflare".'}`,
      );
    }
    try {
      await run('npx', ['wrangler', 'r2', 'bucket', 'create', `${slug}-media`]);
      log('Photo storage created.');
    } catch (error) {
      log(
        '(Photo upload storage was not created. Pasting image links still works. Turn on R2 in your Cloudflare account to enable uploads.)',
      );
    }
  }

  const target = { ...targetFromOpts({}, rec), databaseUrl: product.databaseUrl || '' };
  const db = await connect(target);
  const adminName = String(product.adminName || '').trim();
  try {
    log('Creating the tables…');
    await migrations.migrate(db);
    if ((await db.rows('SELECT customer FROM subscription WHERE id = 1'))[0])
      fail('That database already belongs to a customer.');
    if (Number((await db.rows("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'"))[0].n) > 0)
      fail('That database already has an admin account, so it is not new. Use a fresh database.');
    log('Creating the admin account and an empty store…');
    await run('node', ['scripts/seed.mjs', '--empty', `--preset=${preset}`], {
      env: { ADMIN_EMAIL: adminEmail, ADMIN_PASSWORD: password, STORE_NAME: name },
    });
    const seed = join(root, 'db/seed.sql');
    await db.exec(readFileSync(seed, 'utf8'));
    rmSync(seed, { force: true });
    if (adminName) await db.exec(`UPDATE users SET name = ${lit(adminName)} WHERE role = 'admin';`);
    log('Recording the subscription…');
    await writeLimits(db, limits);
    if (product.branches)
      await writeFulfilment(db, {
        enabled: true,
        max: limitValue(product.maxBranches, 'branches') ?? 0,
      });
    if (product.rx) await writeRx(db, { enabled: true });
    if (product.restaurant) await writeRestaurant(db, { enabled: true });
    if (product.team)
      await writeTeam(db, { enabled: true, max: limitValue(product.maxStaff, 'staff') ?? 0 });
    if (product.slots) await writeSlots(db, { enabled: true });
    if (product.appointments) await writeAppointments(db, { enabled: true });
    if (product.inbox)
      await writeInbox(db, {
        enabled: true,
        retentionDays: 30,
        auto: { order: '', product: '', other: '' },
      });
    if (product.whatsapp) await writeWhatsapp(db, { enabled: true, tag: slug });
    await writeIntegrations(
      db,
      integrationsFrom(product, { couriers: false, allowed: COURIER_CHOICES, payments: false }),
    );
    if (product.taxMode && product.taxMode !== 'none')
      await writeTax(
        db,
        taxFrom({ mode: product.taxMode, province: product.taxProvince, rate: product.taxRate }),
      );
    if (product.pos && product.branches)
      await writePos(db, { enabled: true, max: limitValue(product.maxCashiers, 'cashiers') ?? 0 });
    if (product.warehouses && product.branches)
      await writeWarehouses(db, {
        enabled: true,
        max: limitValue(product.maxWarehouses, 'warehouses') ?? 0,
      });
    if (product.fbr && product.pos)
      await writeFbr(db, { enabled: true, mode: product.fbrMode || 'mock', fee: 0 });
    if (requestsPerDay) await writeRequestLimit(db, requestsPerDay);
    await writeSubscription(
      db,
      {
        customer: name,
        plan: product.plan || '',
        started_at: new Date(startsMs).toISOString(),
        expires_at: new Date(endMs).toISOString(),
        ...support,
      },
      'onboard',
      `first period, ${relative(endMs)}`,
    );
  } finally {
    await db.close();
  }
  saveCustomer({ ...rec, ...neonInfo });

  let url = '';
  if (publish) {
    const currentDeploy = await deploy(rec, log);
    url = currentDeploy.url;
  } else await buildWeb(log).catch(() => {});
  let ownUrl = '';
  if (product.ownAddress && publish && live) {
    try {
      ownUrl = (
        await setupAddress({ ...rec, ...(findOne(slug) || {}) }, log, { sub: product.subdomain })
      ).url;
      url = ownUrl || url;
    } catch (error) {
      log(
        `! The store is live, but its own address was not set up: ${String(error.message).split('\n')[0]} You can do it later on the store's Address tab.`,
      );
    }
  }
  log('Done.');
  return {
    slug,
    name,
    adminEmail,
    password,
    limits: { ...limits, maxRequestsPerDay: requestsPerDay },
    validUntil: new Date(endMs).toISOString(),
    validUntilText: show(endMs, tz),
    url,
    published: !!publish && live,
  };
}
