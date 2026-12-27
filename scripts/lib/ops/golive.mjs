// Moving a store from practice to live.
import { createHash, createHmac } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import pg from 'pg';
import { join } from 'node:path';
import * as migrations from '../migrations.mjs';
import { UserError, connect, root, run } from '../subscription-core.mjs';
import { listCustomers, saveDatabaseUrl, updateCustomer } from '../customers.mjs';
import { configFile, customerTarget, fail, noop } from './shared.mjs';
import { setupCheck, why } from './checks.mjs';
import { neonUrlFor } from './database.mjs';
import { deploy } from './publish.mjs';

// ---- practice -> live ---------------------------------------------------------------------------------------------
// Every table, parents first (children are emptied in the reverse order).
const COPY_TABLES = [
  'users',
  'categories',
  'settings',
  'filters',
  'filter_values',
  'products',
  'product_variants',
  'product_filter_values',
  'product_launch',
  'product_notify',
  'product_reviews',
  'orders',
  'order_items',
  'order_tracking',
  'order_events',
  'order_returns',
  'order_return_media',
  'user_addresses',
  'user_prefs',
  'email_log',
  'discounts',
  'discount_items',
  'wishlist',
  'subscription',
  'subscription_log',
  'store_limits',
  'store_request_limit',
  'store_fulfilment',
  'branches',
  'branch_stock',
  'branch_staff',
  'order_fulfilment',
  'order_slots',
  'order_whatsapp',
  'store_pos',
  'store_team',
  'team_members',
  'variant_barcodes',
  'pos_cashiers',
  'pos_settings',
  'pos_shifts',
  'pos_sales',
  'pos_payments',
  'pos_pin_fails',
  'pos_refunds',
  'pos_refund_items',
  'pos_holds',
  'store_rx',
  'product_rx',
  'rx_staff',
  'prescriptions',
  'order_rx',
  'store_inbox',
  'inbox_threads',
  'inbox_messages',
  'order_prescriptions',
  'store_warehouse',
  'warehouses',
  'warehouse_stock',
  'warehouse_staff',
  'product_expiry',
  'stock_levels',
  'stock_batches',
  'order_batches',
  'stock_movements',
  'stock_receipts',
  'stock_receipt_items',
  'stock_transfers',
  'stock_transfer_items',
  'stock_transfer_events',
  'stock_adjustments',
  // FBR invoicing, loyalty points and "also viewed"
  'store_fbr',
  'store_tax',
  'fbr_profiles',
  'branch_fbr',
  'product_tax',
  'fbr_scenarios',
  'fbr_invoices',
  'store_authority',
  'authority_pos',
  'authority_invoices',
  'store_loyalty',
  'store_slots',
  'store_restaurant',
  'store_appointments',
  'bookable_services',
  'providers',
  'provider_hours',
  'provider_off',
  'provider_services',
  'appointments',
  'appointment_cells',
  'store_whatsapp',
  'whatsapp_credits',
  'whatsapp_messages',
  'loyalty_members',
  'loyalty_orders',
  'loyalty_ledger',
  'product_views',
  // couriers and bank transfer payments
  'store_integrations',
  'store_payment_gateway',
  'gateway_payments',
  'store_couriers',
  'order_shipments',
  'order_shipment_events',
  'order_payments',
  'order_payment_proofs',
];

// An exact copy: empty text stays empty text (the shared lit() turns '' into NULL, which is right for the subscription row but not here).
const copyLit = (value) =>
  value === null || value === undefined
    ? 'NULL'
    : typeof value === 'number'
      ? Number.isFinite(value)
        ? String(value)
        : 'NULL'
      : typeof value === 'boolean'
        ? value
          ? '1'
          : '0'
        : `'${String(value).replace(/'/g, "''")}'`;

const insertSql = (text, result) => {
  const cols = Object.keys(result);
  return `INSERT INTO ${text} (${cols.join(', ')}) VALUES (${cols.map((col) => copyLit(result[col])).join(', ')});`;
};

const canon = (rows) =>
  rows
    .map((row) =>
      JSON.stringify(
        Object.keys(row)
          .sort()
          .map((item) => [item, row[item]]),
      ),
    )
    .sort();

// Reads every table of one database (a target as made by targetFromOpts). Tables the source does not have are skipped.
export async function readStore(target) {
  const db = await connect(target);
  const data = {};
  try {
    for (const copyTable of COPY_TABLES) {
      try {
        data[copyTable] = await db.rows(`SELECT * FROM ${copyTable}`);
      } catch (error) {
        if (!/no such table|does not exist/i.test(String(error.message)))
          fail(
            `Could not read the practice copy (${copyTable}): ${String(error.message).split('\n')[0]}. Nothing was changed.`,
          );
        data[copyTable] = [];
      }
    }
  } finally {
    await db.close();
  }
  return data;
}

// Replaces the contents of the destination with `data` and checks the row counts afterwards. Nothing in the source is touched.
async function writeStore(target, data, log = noop) {
  const db = await connect(target);
  try {
    await migrations.migrate(db);
    const statements = [
      'PRAGMA defer_foreign_keys = on;',
      ...[...COPY_TABLES].reverse().map((copyTable) => `DELETE FROM ${copyTable};`),
    ];
    for (const copyTable of COPY_TABLES)
      for (const item of data[copyTable] || []) statements.push(insertSql(copyTable, item));
    const CHUNK = 150;
    const total = statements.length;
    for (let index = 0; index < total; index += CHUNK) {
      await db.exec(
        ['PRAGMA defer_foreign_keys = on;', ...statements.slice(index, index + CHUNK)].join('\n'),
      );
      if (total > CHUNK)
        log(`Copying… ${Math.min(100, Math.round(((index + CHUNK) / total) * 100))}%`);
    }
    // read everything back and compare it with the source, row by row (not just the counts)
    const bad = [];
    for (const copyTable of COPY_TABLES) {
      const want = canon(data[copyTable] || []);
      let got = [];
      try {
        got = canon(await db.rows(`SELECT * FROM ${copyTable}`));
      } catch {
        /* table missing */
      }
      if (want.length !== got.length || want.some((item, index) => item !== got[index]))
        bad.push(`${copyTable} (${got.length} of ${want.length} rows, or some values differ)`);
    }
    if (bad.length)
      fail(
        `The copy does not match the original for: ${bad.join(', ')}. Nothing was changed on the practice copy; try again.`,
      );
  } finally {
    await db.close();
  }
  return Object.fromEntries(
    COPY_TABLES.map((copyTable) => [copyTable, (data[copyTable] || []).length]),
  );
}

// Same as writeStore, but into Postgres: one transaction (all or nothing), values sent as parameters (no quoting problems), then a read-back.
const pgSsl = (url) =>
  /localhost|127\.0\.0\.1|sslmode=disable/.test(url) ? false : { rejectUnauthorized: false };

async function checkPostgres(url) {
  if (!/^postgres(ql)?:\/\//i.test(String(url || '').trim()))
    fail(
      'The Postgres connection string should start with postgres:// (copy it from your database provider, e.g. Neon).',
    );
  const client = new pg.Client({
    connectionString: url.trim(),
    ssl: pgSsl(url),
    connectionTimeoutMillis: 15000,
  });
  try {
    await client.connect();
    await client.query('SELECT 1');
  } catch (error) {
    fail(
      `Could not connect to that Postgres database: ${String(error.message).split('\n')[0]}. Check the connection string.`,
    );
  } finally {
    await client.end().catch(() => {});
  }
}

async function writeStorePg(url, data, log = noop) {
  pg.types.setTypeParser(20, (value) => Number(value));
  const client = new pg.Client({ connectionString: url, ssl: pgSsl(url) });
  await client.connect();
  try {
    await migrations.migrate({
      kind: 'pg',
      rows: async (query) => (await client.query(query)).rows,
      exec: async (query) => {
        for (const item of query
          .split(/;\s*\n/)
          .map((part) => part.trim().replace(/;$/, ''))
          .filter(Boolean))
          await client.query(item);
      },
    });
    let done = 0;
    const total = COPY_TABLES.reduce(
      (currentTotal, copyTable) => currentTotal + (data[copyTable] || []).length,
      0,
    );
    await client.query('BEGIN');
    try {
      for (const copyTable of [...COPY_TABLES].reverse())
        await client.query(`DELETE FROM ${copyTable}`);
      for (const copyTable of COPY_TABLES)
        for (const item of data[copyTable] || []) {
          const cols = Object.keys(item);
          await client.query(
            `INSERT INTO ${copyTable} (${cols.map((col) => `"${col}"`).join(', ')}) VALUES (${cols.map((_, index) => `$${index + 1}`).join(', ')})`,
            cols.map((col) => (item[col] === undefined ? null : item[col])),
          );
          if (++done % 500 === 0) log(`Copying… ${Math.round((done / total) * 100)}%`);
        }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    }
    const bad = [];
    for (const copyTable of COPY_TABLES) {
      const want = canon(data[copyTable] || []);
      let got = [];
      try {
        got = canon((await client.query(`SELECT * FROM ${copyTable}`)).rows);
      } catch {
        /* missing */
      }
      if (want.length !== got.length || want.some((item, index) => item !== got[index]))
        bad.push(`${copyTable} (${got.length} of ${want.length} rows, or some values differ)`);
    }
    if (bad.length)
      fail(
        `The copy does not match the original for: ${bad.join(', ')}. Nothing was changed on the practice copy; try again.`,
      );
  } finally {
    await client.end().catch(() => {});
  }
  return Object.fromEntries(
    COPY_TABLES.map((copyTable) => [copyTable, (data[copyTable] || []).length]),
  );
}

export const mediaKeys = (data) => {
  const keys = new Set();
  for (const rows of Object.values(data))
    for (const row of rows)
      for (const item of Object.values(row))
        if (typeof item === 'string')
          for (const entry of item.matchAll(/\/api\/media\/([A-Za-z0-9._/-]+)/g))
            keys.add(entry[1]);
  // prescription pictures are private: the row names the file directly (rx/…), with no /api/media link
  for (const prescription of data.prescriptions || [])
    if (prescription.file_key) keys.add(String(prescription.file_key));
  // so are the bank transfer receipts (proofs/…)
  for (const order_payment_proof of data.order_payment_proofs || [])
    if (order_payment_proof.file_key) keys.add(String(order_payment_proof.file_key));
  return [...keys];
};

const MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  avif: 'image/avif',
};

// Photo storage (R2) on Cloudflare. "Already exists" is fine. "R2 is not turned on" stops a move that has uploaded files to carry,
// because quietly leaving them behind is how a live shop ends up with broken pictures.
async function ensureBucket(slug, needed, log, config) {
  try {
    await run(
      'npx',
      ['wrangler', 'r2', 'bucket', 'create', `${slug}-media`, ...(config ? ['-c', config] : [])],
      {
        log: noop,
      },
    );
    log('Photo storage created.');
  } catch (error) {
    const why = String(error.message || error);
    if (/already exists|10004/i.test(why)) {
      log('Photo storage is ready.');
      return;
    }
    const off = /10042|enable r2|r2 .*not.*(enabled|activated)|purchase r2|subscribe to r2/i.test(
      why,
    );
    const msg = off
      ? 'R2 (Cloudflare photo storage) is not turned on for this Cloudflare account. Open dash.cloudflare.com, choose R2 Object Storage, press "Get started" (a payment method is needed, the free allowance is plenty), then try again.'
      : `The photo storage could not be created: ${why.split('\n').filter(Boolean).slice(-1)[0]?.slice(0, 200) || 'unknown error'}`;
    if (needed) fail(`${msg}\nNothing was changed on the practice copy.`);
    log(`(${msg} Pasted image links still work.)`);
  }
}

// Copies uploaded files (photos, return pictures, prescriptions) from a practice store's local storage to the live bucket.
// Four at a time, each tried up to three times, and one that cannot be read is reported rather than stopping the rest.
async function copyMedia({ slug, keys, from, to, log }) {
  log(
    `Copying ${plural(keys.length, 'uploaded file')} (photos and prescriptions) to the live storage…`,
  );
  const tmp = mkdtempSync(join(tmpdir(), 'moonloom-media-'));
  const failed = [];
  let done = 0;
  let why = '';
  const one = async (key, number) => {
    const item = join(tmp, `o${number}`);
    const ext = (key.split('.').pop() || '').toLowerCase();
    let last;
    for (let counter = 0; counter < 3; counter += 1) {
      try {
        await run(
          'npx',
          [
            'wrangler',
            'r2',
            'object',
            'get',
            `${slug}-media/${key}`,
            '--local',
            '--file',
            item,
            '-c',
            from,
          ],
          { log: noop },
        );
        await run(
          'npx',
          [
            'wrangler',
            'r2',
            'object',
            'put',
            `${slug}-media/${key}`,
            '--remote',
            '--file',
            item,
            ...(MIME[ext] ? ['--content-type', MIME[ext]] : []),
            '-c',
            to,
          ],
          { log: noop },
        );
        return;
      } catch (error) {
        last = error;
      }
    }
    failed.push(key);
    why ||=
      String(last?.message || last || '')
        .split('\n')
        .filter(Boolean)
        .slice(-1)[0] || '';
  };
  let next = 0;
  const worker = async () => {
    while (next < keys.length) {
      const index = next++;
      await one(keys[index], index);
      done += 1;
      if (done % 10 === 0 && done < keys.length) log(`  ${done} of ${keys.length} copied…`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, keys.length) }, worker));
  rmSync(tmp, { recursive: true, force: true });
  if (why) log(`(First problem: ${why.slice(0, 200)})`);
  log(
    failed.length
      ? `! ${plural(failed.length, 'file')} could not be copied. Open the store's Updates tab and press "Copy photos again", or upload ${failed.length === 1 ? 'it' : 'them'} again in the admin.`
      : `All ${plural(keys.length, 'file')} copied.`,
  );
  return { copied: keys.length - failed.length, failed };
}

// For a store that is already live: copies the practice store's uploaded files again (safe to repeat; files already there are replaced
// with the same file). Needs the practice copy, which stays on this computer after going live.
export async function recopyMedia(rec, log = noop) {
  if (!(rec.remote || rec.driver === 'pg'))
    fail(`${rec.name} is a practice store: its photos are already where it runs.`);
  const config = rec.config || configFile(rec.slug);
  const practice = join('customers', `${rec.slug}.practice.toml`);
  if (!existsSync(join(root, practice)))
    fail(
      'The practice copy is not on this computer any more, so its files cannot be copied again. Upload the pictures again in the admin.',
    );
  const cf = (await setupCheck()).find((item) => item.id === 'cloudflare');
  if (!cf?.ok)
    fail(
      'Cloudflare is not connected yet. Open Setup and press "Connect Cloudflare", then try again.',
    );
  log('Reading the list of uploaded files…');
  const keys = mediaKeys(await readStore(customerTarget(rec)));
  if (!keys.length) {
    log('This store has no uploaded files.');
    return { copied: 0, failed: [] };
  }
  await ensureBucket(rec.slug, true, log, config);
  return copyMedia({ slug: rec.slug, keys, from: practice, to: config, log });
}

// Turns a practice store (on this computer) into a live one on Cloudflare: new database and photo storage, a full copy of everything,
// the store's settings and keys, and publishing. The practice copy is left untouched on disk but is no longer used (retired).
export async function goLive(rec, log = noop, opts = {}) {
  if (rec.remote || rec.driver === 'pg') fail(`${rec.name} is already live.`);
  const to = opts.to === 'pg' || opts.to === 'postgres' ? 'pg' : 'd1';
  let databaseUrl = String(opts.databaseUrl || '').trim();
  let neonInfo = {};
  if (to === 'pg' && opts.neon) {
    const nd = await neonUrlFor(rec.slug, log);
    databaseUrl = nd.url;
    neonInfo = { neonDb: nd.name, neonProjectId: nd.projectId };
    if (!nd.created && !rec.neonDb) {
      // a database of that name that this store did not make: never overwrite someone else's data
      const client = new pg.Client({ connectionString: databaseUrl, ssl: pgSsl(databaseUrl) });
      try {
        await client.connect();
        const number = Number(
          (
            await client.query(
              "SELECT COUNT(*)::int AS n FROM pg_tables WHERE schemaname = 'public'",
            )
          ).rows[0].n,
        );
        if (number)
          fail(
            `A Neon database named "${nd.name}" already exists and is not empty, so it was left alone. Remove it in Neon, or choose "I have a connection string".`,
          );
      } finally {
        await client.end().catch(() => {});
      }
    }
    updateCustomer(rec.slug, neonInfo); // kept, so trying again reuses it
  }
  if (to === 'pg') await checkPostgres(databaseUrl);
  const config = rec.config || configFile(rec.slug);
  if (!existsSync(join(root, config)))
    fail(`The settings file ${config} is missing, so this store cannot be moved.`);
  const cf = (await setupCheck()).find((item) => item.id === 'cloudflare');
  if (!cf?.ok)
    fail(
      'Cloudflare is not connected yet. Open Setup and press "Connect Cloudflare", then try again.',
    );

  log('Reading the practice copy…');
  const data = await readStore(customerTarget(rec));
  const counts = {
    products: data.products.length,
    orders: data.orders.length,
    customers: data.users.length,
  };
  log(
    `Found ${plural(counts.products, 'product')}, ${plural(counts.orders, 'order')} and ${plural(counts.customers, 'account')}.`,
  );

  const liveConfig = `wrangler.${rec.slug}.live.toml`;
  let toml = readFileSync(join(root, config), 'utf8');
  if (to === 'd1') {
    // a working copy of the settings file that points at the new database; the real file is only replaced once the copy is verified
    let dbId = rec.liveDbId || '';
    if (!dbId) {
      log("Creating the store's database on Cloudflare…");
      try {
        const out = await run('npx', ['wrangler', 'd1', 'create', rec.slug]);
        dbId = (out.match(/database_id\s*[=:]\s*"?([0-9a-f-]{36})"?/i) || [])[1];
        if (!dbId) fail(`Cloudflare did not return a database id:\n${out.slice(-300)}`);
      } catch (error) {
        if (error instanceof UserError) throw error;
        fail(`Could not create the database: ${why(error)}`);
      }
      updateCustomer(rec.slug, { liveDbId: dbId }); // kept, so trying again reuses it
    } else log('Using the database created earlier.');
    toml = toml.replace(/database_id = ".*"/, `database_id = "${dbId}"`);
  } else toml = toPostgresToml(toml);
  writeFileSync(join(root, liveConfig), toml);
  await ensureBucket(rec.slug, mediaKeys(data).length > 0, log);

  log(`Copying everything to the live ${to === 'pg' ? 'Postgres' : ''} database…`);
  const counts2 =
    to === 'pg'
      ? await writeStorePg(databaseUrl, data, log)
      : await writeStore(
          {
            driver: 'd1',
            config: liveConfig,
            remote: true,
            persist: '',
            d1Name: rec.slug,
            databaseUrl: '',
          },
          data,
          log,
        );
  log(
    `Copied ${Object.values(counts2).reduce((total, item) => total + item, 0)} rows. Every row was read back and matches.`,
  );

  // uploaded photos live in the practice store's photo storage: copy each one
  const keys = mediaKeys(data);
  if (keys.length) await copyMedia({ slug: rec.slug, keys, from: config, to: liveConfig, log });

  // the point of no return: the store now points at the live database. The practice copy is kept as it was.
  mkdirSync(join(root, 'customers'), { recursive: true });
  writeFileSync(
    join(root, 'customers', `${rec.slug}.practice.toml`),
    readFileSync(join(root, config), 'utf8'),
  );
  writeFileSync(join(root, config), readFileSync(join(root, liveConfig), 'utf8'));
  rmSync(join(root, liveConfig), { force: true });
  if (to === 'pg') saveDatabaseUrl(rec.slug, databaseUrl);
  const patch = {
    ...(to === 'pg' ? { driver: 'pg', remote: false, ...neonInfo } : { remote: true }),
    goLiveAt: new Date().toISOString(),
    practiceRetired: true,
    secretsSet: false,
    localSecret: undefined,
  };
  updateCustomer(rec.slug, patch);
  const live = { ...rec, ...patch };
  log('The practice copy is retired (kept on this computer, no longer used). Publishing…');
  try {
    const currentDeploy = await deploy(live, log);
    return { ...currentDeploy, live: true, counts };
  } catch (error) {
    throw new UserError(
      `Everything was copied and the store is now set up as live, but publishing did not finish: ${String(error.message).split('\n')[0]}\nPress "Update this store" to publish it.`,
    );
  }
}

// A Postgres store has no D1 database: the D1 block would only make publishing fail, and the driver switches to Postgres.
export const toPostgresToml = (toml) =>
  toml
    .replace(/\[\[d1_databases\]\][^[]*/g, '')
    .replace(/^DB_DRIVER = ".*"/m, 'DB_DRIVER = "postgres"');

export const findOne = (slug) => listCustomers().find((item) => item.slug === slug);

export const plural = (number, item) => `${number} ${item}${number === 1 ? '' : 's'}`;

// A practice store lives in files under .wrangler/state. Miniflare names each file after a hash of the database id (or bucket name),
// so the names can be worked out from the store's settings file and the files simply deleted: no wrangler call, no waiting.
const miniflareName = (kind, name) => {
  const key = createHash('sha256').update(kind).digest();
  const subarray = createHmac('sha256', key).update(name).digest().subarray(0, 16);
  const currentSubarray = createHmac('sha256', key).update(subarray).digest().subarray(0, 16);
  return Buffer.concat([subarray, currentSubarray]).toString('hex');
};

export function removeLocalFiles(toml) {
  const state = join(root, '.wrangler', 'state', 'v3');
  const dbId = (toml.match(/database_id\s*=\s*"([^"]+)"/) || [])[1];
  const bucket = (toml.match(/bucket_name\s*=\s*"([^"]+)"/) || [])[1];
  let count = 0;
  const kill = (path) => {
    if (existsSync(path)) {
      rmSync(path, { recursive: true, force: true });
      count++;
    }
  };
  if (dbId) {
    const item = join(
      state,
      'd1',
      'miniflare-D1DatabaseObject',
      `${miniflareName('miniflare-D1DatabaseObject', dbId)}.sqlite`,
    );
    for (const entry of ['', '-wal', '-shm']) kill(item + entry);
  }
  if (bucket) {
    const item = join(
      state,
      'r2',
      'miniflare-R2BucketObject',
      `${miniflareName('miniflare-R2BucketObject', bucket)}.sqlite`,
    );
    for (const entry of ['', '-wal', '-shm']) kill(item + entry);
    kill(join(state, 'r2', bucket)); // the uploaded photos
  }
  return count;
}
