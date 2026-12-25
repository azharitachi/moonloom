// Copies the whole store between Cloudflare D1 and Postgres (Neon or any Postgres), in either direction.
//
//   node scripts/db-sync.mjs d1-to-pg [options]     D1  -> Postgres
//   node scripts/db-sync.mjs pg-to-d1 [options]     Postgres -> D1
//
// Options
//   --customer=acme the customer's store name (or part of it). Uses THEIR D1 database (live) and their Postgres address.
//                   Postgres address: DATABASE_URL_ACME in .dev.vars (or DATABASE_URL). Add --local to use their local D1 copy.
//   --remote        use the deployed D1 database (default: the local one used by `wrangler dev`)
//   --merge         add / update rows by id and keep rows that only exist in the target (default: replace = target
//                   tables are emptied first, so the target ends up identical to the source)
//   --init          create the tables in the target first (runs the migrations the target has not run yet, safe to repeat)
//   --skip=a,b      leave tables out, e.g. --skip=email_log,orders
//   --dry           only show what would be copied
//   --yes           do not ask for confirmation
//
// Environment (also read from .dev.vars): DATABASE_URL = Postgres connection string, D1_NAME = D1 database name
// (default: the database_name in wrangler.toml).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';
import pg from 'pg';
import { databaseUrlFor, findCustomer } from './lib/customers.mjs';
import { helpIfAsked } from './lib/help.mjs';
import * as migrations from './lib/migrations.mjs';
import { tool } from './lib/subscription-core.mjs';

helpIfAsked(import.meta.url);

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const direction = args.find((arg) => !arg.startsWith('--'));
const flag = (number) => args.includes(`--${number}`);
const opt = (number) => (args.find((arg) => arg.startsWith(`--${number}=`)) || '').split('=')[1];

if (!['d1-to-pg', 'pg-to-d1'].includes(direction)) {
  console.error(
    'Usage: node scripts/db-sync.mjs <d1-to-pg | pg-to-d1> [--remote] [--merge] [--init] [--skip=a,b] [--dry] [--yes]',
  );
  process.exit(1);
}

// ---- config -----------------------------------------------------------------------------------------------
function dotenv(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match && !line.trim().startsWith('#')) out[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
const env = { ...dotenv(join(root, '.dev.vars')), ...process.env };
let customer = null;
if (opt('customer')) {
  try {
    customer = await findCustomer(opt('customer'), { ask: true });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
const DATABASE_URL = customer ? databaseUrlFor(customer, env) : env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error(
    customer
      ? `Set DATABASE_URL_${customer.slug.toUpperCase().replace(/-/g, '_')} (in .dev.vars) to ${customer.name}'s Postgres connection string.`
      : 'Set DATABASE_URL (in .dev.vars or the environment) to the Postgres connection string.',
  );
  process.exit(1);
}
const CONFIG = customer?.config || '';
const D1_NAME =
  env.D1_NAME ||
  (readFileSync(join(root, CONFIG || 'wrangler.toml'), 'utf8').match(
    /database_name\s*=\s*"([^"]+)"/,
  ) || [])[1] ||
  'moonloom';
const where =
  flag('remote') || (customer && customer.remote !== false && !flag('local'))
    ? '--remote'
    : '--local';
const merge = flag('merge');
const skip = new Set((opt('skip') || '').split(',').filter(Boolean));

// Parents first. Children are deleted in the reverse order.
const TABLES = {
  users: ['id'],
  categories: ['id'],
  settings: ['key'],
  filters: ['id'],
  filter_values: ['id'],
  products: ['id'],
  product_variants: ['id'],
  product_filter_values: ['product_id', 'value_id'],
  product_launch: ['product_id'],
  product_notify: ['id'],
  product_reviews: ['id'],
  orders: ['id'],
  order_items: ['id'],
  order_tracking: ['order_id'],
  order_events: ['id'],
  order_returns: ['id'],
  order_return_media: ['id'],
  user_addresses: ['id'],
  user_prefs: ['user_id'],
  email_log: ['id'],
  discounts: ['id'],
  discount_items: ['id'],
  wishlist: ['user_id', 'product_id'],
  subscription: ['id'],
  subscription_log: ['id'],
  store_limits: ['id'],
  store_fulfilment: ['id'],
  branches: ['id'],
  branch_stock: ['branch_id', 'variant_id'],
  branch_staff: ['user_id'],
  order_fulfilment: ['order_id'],
  order_slots: ['order_id'],
  store_slots: ['id'],
  store_rx: ['id'],
  product_rx: ['product_id'],
  rx_staff: ['user_id'],
  prescriptions: ['id'],
  order_rx: ['order_id'],
  store_inbox: ['id'],
  inbox_threads: ['id'],
  inbox_messages: ['id'],
  order_prescriptions: ['order_id', 'prescription_id'],
  store_pos: ['id'],
  store_team: ['id'],
  team_members: ['user_id'],
  variant_barcodes: ['barcode'],
  pos_cashiers: ['user_id'],
  pos_settings: ['id'],
  pos_shifts: ['id'],
  pos_sales: ['order_id'],
  pos_payments: ['id'],
  pos_pin_fails: ['cashier_id'],
  pos_refunds: ['id'],
  pos_refund_items: ['refund_id', 'order_item_id'],
  pos_holds: ['id'],
  store_integrations: ['id'],
  store_request_limit: ['id'],
  store_payment_gateway: ['provider'],
  gateway_payments: ['id'],
  store_couriers: ['courier'],
  order_shipments: ['id'],
  order_shipment_events: ['id'],
  order_payments: ['order_id'],
  order_payment_proofs: ['id'],
};
const tables = Object.keys(TABLES).filter((key) => !skip.has(key));

// ---- D1 (through wrangler) ----------------------------------------------------------------------------------
function wrangler(extra) {
  const currentTool = tool('npx', [
    'wrangler',
    'd1',
    'execute',
    D1_NAME,
    where,
    '--json',
    ...(CONFIG ? ['-c', CONFIG] : []),
    ...extra,
  ]);
  const out = execFileSync(currentTool.cmd, currentTool.args, {
    shell: currentTool.shell,
    windowsHide: true,
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return JSON.parse(out.slice(out.search(/^\[\s*$/m))); // skip any warning lines before the JSON
}
const d1Rows = (sql) => wrangler(['--command', sql])[0].results || [];
function d1Exists(text) {
  return d1Rows(`SELECT name FROM sqlite_master WHERE type='table' AND name='${text}'`).length > 0;
}
const lit = (value) =>
  value === null || value === undefined
    ? 'NULL'
    : typeof value === 'number'
      ? String(value)
      : typeof value === 'boolean'
        ? value
          ? '1'
          : '0'
        : `'${String(value).replace(/'/g, "''")}'`;

function d1Write(data) {
  const sql = [];
  if (!merge) for (const table of [...tables].reverse()) sql.push(`DELETE FROM ${table};`);
  for (const table of tables) for (const item of data[table]) sql.push(upsert(table, item, lit));
  const dir = mkdtempSync(join(tmpdir(), 'moonloom-sync-'));
  const file = join(dir, 'sync.sql');
  writeFileSync(file, sql.join('\n'));
  try {
    wrangler(['--file', file]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function upsert(text, row, fmt) {
  const cols = Object.keys(row);
  const pk = TABLES[text];
  const update = cols.filter((col) => !pk.includes(col));
  const tail = merge
    ? update.length
      ? ` ON CONFLICT (${pk.join(', ')}) DO UPDATE SET ${update.map((item) => `${item} = excluded.${item}`).join(', ')}`
      : ` ON CONFLICT (${pk.join(', ')}) DO NOTHING`
    : '';
  return `INSERT INTO ${text} (${cols.join(', ')}) VALUES (${cols.map((col) => fmt(row[col])).join(', ')})${tail};`;
}

// ---- Postgres -----------------------------------------------------------------------------------------------
pg.types.setTypeParser(20, (value) => Number(value)); // bigint -> number (counts, money)
const client = new pg.Client({
  connectionString: DATABASE_URL,
  ssl:
    /localhost|127\.0\.0\.1/.test(DATABASE_URL) || /sslmode=disable/.test(DATABASE_URL)
      ? false
      : { rejectUnauthorized: false },
});
const pgRows = async (sql, params) => (await client.query(sql, params)).rows;
const pgExists = async (text) =>
  (await pgRows('SELECT to_regclass($1) AS r', [`public.${text}`]))[0].r !== null;

async function pgWrite(data) {
  await client.query('BEGIN');
  try {
    if (!merge)
      for (const table of [...tables].reverse()) await client.query(`DELETE FROM ${table}`);
    for (const table of tables) {
      for (const item of data[table]) {
        const cols = Object.keys(item);
        const pk = TABLES[table];
        const update = cols.filter((col) => !pk.includes(col));
        const tail = merge
          ? update.length
            ? ` ON CONFLICT (${pk.join(', ')}) DO UPDATE SET ${update.map((entry) => `${entry} = EXCLUDED.${entry}`).join(', ')}`
            : ` ON CONFLICT (${pk.join(', ')}) DO NOTHING`
          : '';
        await client.query(
          `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((_, index) => `$${index + 1}`).join(', ')})${tail}`,
          cols.map((col) => item[col]),
        );
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function initSchema(target) {
  // the same runner as every other tool: runs only the migrations this database has not run yet
  await migrations.migrate(
    target === 'pg'
      ? {
          kind: 'pg',
          rows: async (query) => (await client.query(query)).rows,
          exec: async (query) => {
            for (const item of query
              .split(/;\s*\n/)
              .map((part) => part.trim().replace(/;$/, ''))
              .filter(Boolean))
              await client.query(item);
          },
        }
      : {
          kind: 'd1',
          rows: async (query) => wrangler(['--command', query])[0].results || [],
          exec: async (query) => {
            const item = join(mkdtempSync(join(tmpdir(), 'moonloom-mig-')), 'm.sql');
            writeFileSync(item, query);
            wrangler(['--file', item]);
          },
        },
    { log: (match) => console.log(match) },
  );
  console.log('Schema created / checked in the target.');
}

// ---- run ----------------------------------------------------------------------------------------------------
const toPg = direction === 'd1-to-pg';
const srcName = toPg ? `D1 (${where.slice(2)}, ${D1_NAME})` : 'Postgres';
const dstName = toPg ? 'Postgres' : `D1 (${where.slice(2)}, ${D1_NAME})`;

await client.connect();
try {
  if (flag('init')) await initSchema(toPg ? 'pg' : 'd1');

  const data = {};
  const before = {};
  for (const table of tables) {
    const srcOk = toPg ? d1Exists(table) : await pgExists(table);
    if (!srcOk)
      throw new Error(`Source has no "${table}" table. Run the migration on the source first.`);
    const dstOk = toPg ? await pgExists(table) : d1Exists(table);
    if (!dstOk) throw new Error(`Target has no "${table}" table. Add --init to create the tables.`);
    data[table] = toPg ? d1Rows(`SELECT * FROM ${table}`) : await pgRows(`SELECT * FROM ${table}`);
    before[table] = toPg
      ? (await pgRows(`SELECT COUNT(*)::int AS n FROM ${table}`))[0].n
      : d1Rows(`SELECT COUNT(*) AS n FROM ${table}`)[0].n;
  }

  console.log(
    `\n${srcName}  ->  ${dstName}   (${merge ? 'merge: add + update by id, keep extra rows' : 'replace: target tables are emptied first'})\n`,
  );
  console.log('table'.padEnd(24) + 'copy'.padStart(8) + 'target now'.padStart(14));
  for (const table of tables)
    console.log(
      table.padEnd(24) +
        String(data[table].length).padStart(8) +
        String(before[table]).padStart(14),
    );

  if (flag('dry')) {
    console.log('\nDry run - nothing changed.');
    process.exit(0);
  }
  if (!flag('yes')) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const question = await rl.question(
      `\nThis ${merge ? 'changes' : 'OVERWRITES'} ${dstName}. Type "yes" to continue: `,
    );
    rl.close();
    if (question.trim().toLowerCase() !== 'yes') {
      console.log('Cancelled.');
      process.exit(0);
    }
  }

  if (toPg) await pgWrite(data);
  else d1Write(data);
  console.log(
    `\nDone. Rows copied: ${tables.reduce((total, table) => total + data[table].length, 0)}`,
  );
} catch (error) {
  console.error(
    `\nSync failed: ${
      error.stderr?.toString().trim().split('\n').slice(-3).join('\n') || error.message
    }`,
  );
  process.exitCode = 1;
} finally {
  await client.end();
}
