// Shared by scripts/onboard-customer.mjs and scripts/subscription.mjs: argument parsing, talking to the customer's
// database (Cloudflare D1 through wrangler, or Postgres), dates, and the subscription row itself.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { trackList } from './migrations.mjs';
import { monthStart } from '../../api/shared/services/whatsapp/credits.js';

// NOT new URL(...).pathname: on Windows that gives "/C:/Users/..." which is not a path.
export const root = fileURLToPath(new URL('../..', import.meta.url));

// How to start a command on any system. Wrangler is started with this project's own copy through Node (no shell, no
// "npx.cmd" problems on Windows, no quoting of arguments). Other npm/npx calls go through the shell on Windows only.
export function tool(cmd, args) {
  if (cmd === 'npx' && args[0] === 'wrangler') {
    const js = join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
    if (existsSync(js))
      return { cmd: process.execPath, args: [js, ...args.slice(1)], shell: false };
  }
  if (process.platform === 'win32' && (cmd === 'npm' || cmd === 'npx'))
    return {
      cmd,
      args: args.map((arg) =>
        /[\s"&|<>^]/.test(arg)
          ? `"${String(arg)
              .replace(/(\\*)"/g, '$1$1\\"')
              .replace(/(\\+)$/, '$1$1')}"`
          : arg,
      ),
      shell: true,
    };
  return { cmd, args, shell: false };
}

// ---- arguments ----------------------------------------------------------------------------------------------
export function parseArgs(argv = process.argv.slice(2)) {
  const positional = [];
  const opts = {};
  for (const item of argv) {
    const match = item.match(/^--([a-z0-9-]+)(?:=(.*))?$/i);
    if (match) opts[match[1]] = match[2] === undefined ? true : match[2];
    else positional.push(item);
  }
  return { positional, opts };
}

function dotenv(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match && !line.trim().startsWith('#')) out[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
export const env = { ...dotenv(join(root, '.dev.vars')), ...process.env };

export const lit = (value) =>
  value === null || value === undefined || value === ''
    ? 'NULL'
    : typeof value === 'number'
      ? String(value)
      : `'${String(value).replace(/'/g, "''")}'`;
// Problems the user can fix ("--months must be a number") are thrown as UserError; the CLIs print them, the console shows them.
export class UserError extends Error {}
export const die = (msg) => {
  throw new UserError(msg);
};
export async function runCli(main) {
  try {
    await main();
  } catch (error) {
    console.error(`\n✗ ${error.message}\n`);
    if (!(error instanceof UserError) && process.env.DEBUG) console.error(error.stack);
    process.exit(1);
  }
}

// eslint-disable-next-line no-control-regex -- matching terminal colour codes on purpose
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
// What to tell the person when a program fails. Wrangler ends with housekeeping lines ("Logs were written to…", "Need help?"),
// so the tail of its output often hides the real reason: start from its first [ERROR] block when there is one.
function whyItFailed(all) {
  const lines = String(all)
    .replace(ANSI, '')
    .split('\n')
    .map((part) => part.trimEnd())
    .filter((item) => item.trim());
  const noise = /^(logs were written to|if you think this is a bug|need help|🪵|\s*$)/i;
  const at = lines.findIndex((line) => /\[ERROR\]|^\s*(✘|X|Error:)/.test(line));
  const body = at >= 0 ? lines.slice(at) : lines;
  const useful = body.filter((item) => !noise.test(item.trim()));
  return (useful.length ? useful : lines)
    .slice(at >= 0 ? 0 : -6)
    .slice(0, 14)
    .join('\n');
}

// Runs a program and streams each line of its output to log(). Resolves with all of stdout, rejects with the tail of the output.
export function run(cmd, args, { cwd = root, input, log, env: extra = {}, timeout = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const currentTool = tool(cmd, args);
    const child = spawn(currentTool.cmd, currentTool.args, {
      shell: currentTool.shell,
      windowsHide: true,
      cwd,
      env: {
        ...process.env,
        NO_COLOR: '1',
        FORCE_COLOR: '0',
        WRANGLER_SEND_METRICS: 'false',
        ...extra,
      },
      stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let all = '';
    let buf = '';
    const feed = (chunk) => {
      buf += chunk;
      let index;
      while ((index = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, index).replace(ANSI, '').trimEnd();
        buf = buf.slice(index + 1);
        if (line.trim() && log) log(line);
      }
    };
    child.stdout.on('data', (event) => {
      out += event;
      all += event;
      feed(String(event));
    });
    child.stderr.on('data', (event) => {
      all += event;
      feed(String(event));
    });
    // Optional: stop a program that takes too long (for example when the network is unreachable).
    // Answer at once: a helper started by the program can keep its output open long after it is stopped.
    const timer = timeout
      ? setTimeout(() => {
          child.kill();
          const error = new Error(`${cmd} timed out after ${Math.round(timeout / 1000)} seconds`);
          error.output = all;
          reject(error);
        }, timeout)
      : null;
    child.on('error', (event) => {
      clearTimeout(timer);
      reject(new Error(`Could not start ${cmd}: ${event.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (buf.trim() && log) log(buf.replace(ANSI, '').trimEnd());
      if (code === 0) resolve(out);
      else {
        const error = new Error(whyItFailed(all) || `${cmd} stopped with code ${code}`);
        error.output = all;
        reject(error);
      }
    });
    if (input) {
      child.stdin.write(input);
      child.stdin.end();
    }
  });
}

// ---- dates --------------------------------------------------------------------------------------------------
const DAY = 86400000;

// "+05:00" -> minutes
function offsetMinutes(tz) {
  const match = String(tz).match(/^([+-])(\d{1,2})(?::?(\d{2}))?$/);
  if (!match) die(`Bad --tz "${tz}". Use an offset such as +05:00 (Pakistan) or +00:00.`);
  return (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3] || 0));
}

// "2027-01-31" -> the END of that day in the customer's time zone (23:59:59), so "until the 31st" means all of the 31st.
// A full timestamp ("2027-01-31T10:00:00+05:00" or "...Z") is used exactly as given.
function parseUntil(text, tz = '+05:00') {
  const content = String(text).trim();
  let label;
  if (/^\d{4}-\d{2}-\d{2}$/.test(content))
    label = Date.parse(`${content}T23:59:59Z`) - offsetMinutes(tz) * 60000;
  else label = Date.parse(content);
  if (Number.isNaN(label))
    die(`Cannot read the date "${text}". Use YYYY-MM-DD (e.g. 2027-01-31) or a full timestamp.`);
  return label;
}

function addMonths(ms, months) {
  const date = new Date(ms);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, last)); // 31 Jan + 1 month = 28 Feb, not 3 Mar
  return date.getTime();
}

export const addDays = (ms, number) => ms + number * DAY;

export function periodFrom(base, opts, tz) {
  const months = opts.months !== undefined ? Number(opts.months) : null;
  const days = opts.days !== undefined ? Number(opts.days) : null;
  if (months !== null && (!Number.isFinite(months) || months <= 0))
    die('--months must be a positive number.');
  if (days !== null && (!Number.isFinite(days) || days <= 0))
    die('--days must be a positive number.');
  if (opts.until) return parseUntil(opts.until, tz);
  if (months !== null || days !== null) {
    let text = base;
    if (months) text = addMonths(text, months);
    if (days) text = addDays(text, days);
    // end of the day in the customer's zone, so "12 months from 20 Nov" ends at the close of 20 Nov
    const off = offsetMinutes(tz) * 60000;
    const local = new Date(text + off);
    return (
      Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 23, 59, 59) - off
    );
  }
  return null;
}

export function show(ms, tz = '+05:00') {
  const off = offsetMinutes(tz) * 60000;
  const date = new Date(ms + off);
  const callback = (number) => String(number).padStart(2, '0');
  return `${date.getUTCFullYear()}-${callback(date.getUTCMonth() + 1)}-${callback(date.getUTCDate())} ${callback(date.getUTCHours())}:${callback(date.getUTCMinutes())} (UTC${tz})`;
}
export const relative = (ms, now = Date.now()) => {
  const days = Math.ceil((ms - now) / DAY);
  return ms <= now
    ? now - ms < DAY
      ? 'expired today'
      : `expired ${Math.floor((now - ms) / DAY)} day(s) ago`
    : `${days} day(s) left`;
};

// ---- the customer's database ---------------------------------------------------------------------------------
// Target: --pg (DATABASE_URL, or --database-url=...) | --remote | local D1 (default, what `wrangler dev` uses)
// --config=wrangler.acme.toml picks the customer's wrangler file; --customer=acme is shorthand for it and means --remote.
export function targetFromOpts(opts, record = null) {
  for (const item of ['persist-to', 'config', 'database-url', 'db'])
    if (opts[item] === true) die(`Write --${item}=value with an equals sign (no space).`);
  // `record` = the customer found by name (see lib/customers.mjs). Without one, the flags below pick the database.
  const config = opts.config || record?.config || '';
  if (config && !existsSync(join(root, config)))
    die(`Cannot find ${config}. Run onboard-customer first, or pass the right --config.`);
  const toml = readFileSync(join(root, config || 'wrangler.toml'), 'utf8');
  const recDriver = record ? (record.driver === 'pg' ? 'pg' : 'd1') : null;
  const driver = opts.pg
    ? 'pg'
    : recDriver && !opts.remote && !opts.local
      ? recDriver
      : /DB_DRIVER\s*=\s*"postgres"/i.test(toml) && !opts.remote && !opts.local
        ? 'pg'
        : 'd1';
  return {
    driver,
    config,
    // a customer's live database is the default; --local works on a local copy instead
    remote:
      !!opts.remote || (!!record && !opts.local && driver === 'd1' && record.remote !== false),
    persist: opts['persist-to'] || '',
    d1Name: opts.db || (toml.match(/database_name\s*=\s*"([^"]+)"/) || [])[1] || 'moonloom',
    databaseUrl:
      opts['database-url'] ||
      (record
        ? env[`DATABASE_URL_${record.slug.toUpperCase().replace(/-/g, '_')}`] ||
          env.DATABASE_URL ||
          ''
        : env.DATABASE_URL || ''),
  };
}

export const describeTarget = (text) =>
  text.driver === 'pg'
    ? 'Postgres'
    : `Cloudflare D1 "${text.d1Name}" (${text.remote ? 'REMOTE - the live database' : 'local'})${text.config ? `, ${text.config}` : ''}`;

// Starting wrangler takes seconds of processor time. Run only a few at once, so that a screen asking about many stores
// at the same moment queues them instead of making the whole computer (and every other screen) crawl.
const WRANGLER_AT_ONCE = 2;
let wranglerRunning = 0;
const wranglerWaiting = [];
async function oneWranglerAtATime(task) {
  if (wranglerRunning >= WRANGLER_AT_ONCE) await new Promise((go) => wranglerWaiting.push(go));
  wranglerRunning += 1;
  try {
    return await task();
  } finally {
    wranglerRunning -= 1;
    wranglerWaiting.shift()?.();
  }
}

export async function connect(text) {
  if (text.driver === 'pg') {
    if (!text.databaseUrl)
      die(
        'Postgres target needs DATABASE_URL (in the environment, .dev.vars, or --database-url=...).',
      );
    pg.types.setTypeParser(20, (value) => Number(value));
    const local = /localhost|127\.0\.0\.1|sslmode=disable/.test(text.databaseUrl);
    const client = new pg.Client({
      connectionString: text.databaseUrl,
      ssl: local ? false : { rejectUnauthorized: false },
    });
    // a database that hangs up (idle timeout, restart, network blip) emits 'error' on the client; with no listener Node
    // treats that as uncaught and ends the whole process (the Console container) — keep it as an error of the next query
    client.on('error', () => {});
    await client.connect();
    return {
      kind: 'pg',
      async rows(sql) {
        return (await client.query(sql)).rows;
      },
      async rowsMany(sqls) {
        const out = [];
        for (const sql of sqls) out.push((await client.query(sql)).rows);
        return out;
      },
      async exec(sql) {
        const statements = sql
          .split(/;\s*\n/)
          .map((part) => part.trim().replace(/;$/, ''))
          .filter(Boolean);
        for (const statement of statements) await client.query(statement);
      },
      close: () => client.end(),
    };
  }
  const base = [
    'wrangler',
    'd1',
    'execute',
    text.d1Name,
    text.remote ? '--remote' : '--local',
    '--json',
  ];
  if (text.config) base.push('-c', text.config);
  if (text.persist && !text.remote) base.push('--persist-to', text.persist);
  const wr = async (extra) => {
    try {
      const out = await oneWranglerAtATime(() => run('npx', [...base, ...extra]));
      return JSON.parse(out.slice(out.search(/^\[\s*$/m))); // skip any warning lines before the JSON
    } catch (error) {
      const msg = String(error.message)
        .split('\n')
        .filter((part) => /error|no such|not found|fail|authenticat|login/i.test(part))
        .slice(0, 3)
        .join(' | ');
      throw new Error(msg || error.message);
    }
  };
  return {
    kind: 'd1',
    async rows(sql) {
      return (await wr(['--command', sql]))[0]?.results || [];
    },
    // Several SELECTs in ONE wrangler call (starting wrangler takes seconds, so asking one question at a time is very slow).
    async rowsMany(sqls) {
      const res = await wr(['--command', sqls.join(';\n')]);
      if (res.length !== sqls.length) throw new Error('unexpected answer from the database');
      return res.map((re) => re.results || []);
    },
    async exec(sql) {
      const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
      const { tmpdir } = await import('node:os');
      const dir = mkdtempSync(join(tmpdir(), 'moonloom-sub-'));
      const item = join(dir, 'q.sql');
      writeFileSync(item, sql);
      try {
        await wr(['--file', item]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    close() {},
  };
}

// ---- the subscription row ------------------------------------------------------------------------------------
// Everything the Console needs to show a store, fetched with one round trip. The readers below ask for exactly these queries, so
// they get their answers from here instead of starting wrangler again. If any table is missing (an older store) the single call
// fails, and we quietly fall back to asking one question at a time.
const LIMITS_WITH_VARIANTS =
  'SELECT max_products, max_categories, max_promotions, max_variants FROM store_limits WHERE id = 1';
const statusQueries = (kind) => [
  'SELECT 1 FROM subscription LIMIT 1',
  'SELECT * FROM subscription WHERE id = 1',
  LIMITS_WITH_VARIANTS,
  'SELECT max_products, max_categories, max_promotions FROM store_limits WHERE id = 1',
  'SELECT branches_enabled, max_branches FROM store_fulfilment WHERE id = 1',
  'SELECT pos_enabled, max_cashiers FROM store_pos WHERE id = 1',
  'SELECT team_enabled, max_staff FROM store_team WHERE id = 1',
  'SELECT enabled, max_warehouses FROM store_warehouse WHERE id = 1',
  'SELECT rx_enabled FROM store_rx WHERE id = 1',
  'SELECT enabled, windows FROM store_slots WHERE id = 1',
  'SELECT * FROM store_inbox WHERE id = 1',
  'SELECT enabled, mode, pos_fee FROM store_fbr WHERE id = 1',
  'SELECT * FROM store_tax WHERE id = 1',
  'SELECT enabled, open, prep_minutes FROM store_restaurant WHERE id = 1',
  'SELECT enabled FROM store_appointments WHERE id = 1',
  'SELECT enabled FROM store_whatsapp WHERE id = 1',
  whatsappSums(new Date()),
  WHATSAPP_RECENT,
  'SELECT couriers_enabled, couriers_allowed, payments_enabled FROM store_integrations WHERE id = 1',
  'SELECT max_per_day FROM store_request_limit WHERE id = 1',
  'SELECT day, n FROM request_counts ORDER BY day DESC LIMIT 1',
  "SELECT COUNT(*) AS n FROM marketing_requests WHERE status IN ('requested', 'paid')",
  ...[
    'branches',
    'pos_cashiers',
    'team_members',
    'warehouses',
    'products',
    'product_variants',
    'categories',
    'discounts',
  ].map((item) => `SELECT COUNT(*) AS n FROM ${item}`),
  trackList(kind), // which updates the database has had (the schema line)
];
const TABLES = {
  d1: "SELECT name FROM sqlite_master WHERE type = 'table'",
  pg: 'SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema()',
};
const tableOf = (sql) => /\bFROM\s+([a-z0-9_]+)/i.exec(sql)?.[1];
export async function withStatusPrefetched(db) {
  if (!db.rowsMany) return db;
  const all = statusQueries(db.kind);
  const answers = new Map();
  const ask = async (sqls, have) => {
    const rows = await db.rowsMany(sqls);
    sqls.forEach((sql, index) => answers.set(sql, rows[index]));
    // a table this store does not have yet answers the way a missing table always did: with the error the reader expects
    for (const sql of all)
      if (!answers.has(sql) && !have.has(tableOf(sql)))
        answers.set(sql, new Error(`no such table: ${tableOf(sql)}`));
  };
  const everything = { has: () => true };
  try {
    await ask(all, everything); // a store that is up to date: ONE call
  } catch {
    try {
      // an older store (a table or column is missing): ONE call to see its tables, ONE for what it has — not one call per question
      const tables = new Set((await db.rows(TABLES[db.kind])).map((item) => item.name));
      const present = all.filter((sql) => tables.has(tableOf(sql)));
      try {
        await ask(present, tables);
      } catch {
        await ask(
          present.filter((sql) => sql !== LIMITS_WITH_VARIANTS),
          tables,
        ); // the store without the variant limit yet
        answers.set(LIMITS_WITH_VARIANTS, new Error('no such column: max_variants'));
      }
    } catch {
      return db;
    }
  }
  return {
    ...db,
    rows: async (sql) => {
      if (!answers.has(sql)) return db.rows(sql);
      const answer = answers.get(sql);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

// Collects the writes and sends them in one go (flush), instead of one wrangler start per statement.
export function queueWrites(db) {
  const parts = [];
  return {
    ...db,
    exec: async (sql) => {
      parts.push(sql);
    },
    flush: async () => {
      if (!parts.length) return;
      const all = parts.join('\n');
      parts.length = 0;
      await db.exec(all);
    },
  };
}

export async function hasSubscriptionTable(db) {
  try {
    await db.rows('SELECT 1 FROM subscription LIMIT 1');
    return true;
  } catch {
    return false;
  }
}
export async function readSubscription(db) {
  if (!(await hasSubscriptionTable(db)))
    die('This database has no "subscription" table. Apply the database migrations first.');
  return (await db.rows('SELECT * FROM subscription WHERE id = 1'))[0] || null;
}

export async function writeSubscription(db, row, action, note = '') {
  const now = new Date().toISOString();
  const cols = [
    'customer',
    'plan',
    'started_at',
    'expires_at',
    'support_name',
    'support_email',
    'support_phone',
    'support_whatsapp',
    'support_hours',
  ];
  const vals = cols.map((col) => lit(row[col]));
  const sets = cols.map((col) => `${col} = excluded.${col}`).join(', ');
  await db.exec(
    `INSERT INTO subscription (id, ${cols.join(', ')}, updated_at) VALUES (1, ${vals.join(', ')}, ${lit(now)})
     ON CONFLICT (id) DO UPDATE SET ${sets}, updated_at = excluded.updated_at;
     INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(crypto.randomUUID())}, ${lit(now)}, ${lit(action)}, ${lit(row.expires_at)}, ${lit(note)});`,
  );
}

export function supportFromOpts(opts, prev = {}) {
  const pick = (opt, envKey, old) =>
    opts[opt] !== undefined && opts[opt] !== true ? String(opts[opt]) : env[envKey] || old || '';
  return {
    support_name: pick('support-name', 'SUPPORT_NAME', prev.support_name),
    support_email: pick('support-email', 'SUPPORT_EMAIL', prev.support_email),
    support_phone: pick('support-phone', 'SUPPORT_PHONE', prev.support_phone),
    support_whatsapp: pick('support-whatsapp', 'SUPPORT_WHATSAPP', prev.support_whatsapp).replace(
      /\D/g,
      '',
    ),
    support_hours: pick('support-hours', 'SUPPORT_HOURS', prev.support_hours),
  };
}

// ---- store limits (max products / categories / promotions; 0 = no limit) -----------------------------------------------
export const LIMIT_KEYS = ['maxProducts', 'maxCategories', 'maxPromotions'];
export const LIMIT_LABELS = {
  maxProducts: 'products',
  maxCategories: 'categories',
  maxPromotions: 'promotions',
};
// "50" -> 50, "unlimited" / "0" -> 0, nothing -> null (not answered yet), anything else -> an error
export function limitValue(value, label) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const lowerCase = String(value).trim().toLowerCase();
  if (['unlimited', 'none', 'no limit', '∞'].includes(lowerCase)) return 0;
  if (!/^\d{1,7}$/.test(lowerCase))
    die(`The ${label} limit must be a whole number (or "unlimited").`);
  return Number(lowerCase);
}
export async function readLimits(db) {
  const row = async () => {
    try {
      return (
        await db.rows(
          'SELECT max_products, max_categories, max_promotions, max_variants FROM store_limits WHERE id = 1',
        )
      )[0];
    } catch {
      // a store that has not had the variant-limit update yet
      return (
        await db.rows(
          'SELECT max_products, max_categories, max_promotions FROM store_limits WHERE id = 1',
        )
      )[0];
    }
  };
  try {
    const result = await row();
    return result
      ? {
          maxProducts: Number(result.max_products) || 0,
          maxCategories: Number(result.max_categories) || 0,
          maxPromotions: Number(result.max_promotions) || 0,
          maxVariants: Number(result.max_variants) || 0,
        }
      : null;
  } catch {
    return null;
  }
}
// maxVariants is optional: left out, the store keeps the one it has (0 = the usual maximum of variants per product).
export async function writeLimits(db, line) {
  const now = new Date().toISOString();
  const withVariants = line.maxVariants !== undefined;
  await db.exec(`INSERT INTO store_limits (id, max_products, max_categories, max_promotions, max_variants, updated_at) VALUES (1, ${Number(line.maxProducts) || 0}, ${Number(line.maxCategories) || 0}, ${Number(line.maxPromotions) || 0}, ${Number(line.maxVariants) || 0}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET max_products = excluded.max_products, max_categories = excluded.max_categories, max_promotions = excluded.max_promotions${withVariants ? ', max_variants = excluded.max_variants' : ''}, updated_at = excluded.updated_at;`);
}
// Branches (physical stores) are an extra the service owner switches on per store; 0 = no limit on how many.
export async function readFulfilment(db) {
  try {
    const result = (
      await db.rows('SELECT branches_enabled, max_branches FROM store_fulfilment WHERE id = 1')
    )[0];
    return { enabled: !!Number(result?.branches_enabled), max: Number(result?.max_branches) || 0 };
  } catch {
    return { enabled: false, max: 0 };
  }
}
export async function writeFulfilment(db, mode) {
  const now = new Date().toISOString();
  await db.exec(`INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, ${mode.enabled ? 1 : 0}, ${Number(mode.max) || 0}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET branches_enabled = excluded.branches_enabled, max_branches = excluded.max_branches, updated_at = excluded.updated_at;`);
}
// The till (POS) is a second extra, only for stores with branches; 0 = no limit on cashiers.
export async function readPos(db) {
  try {
    const result = (
      await db.rows('SELECT pos_enabled, max_cashiers FROM store_pos WHERE id = 1')
    )[0];
    return { enabled: !!Number(result?.pos_enabled), max: Number(result?.max_cashiers) || 0 };
  } catch {
    return { enabled: false, max: 0 };
  }
}
export async function writePos(db, mode) {
  const now = new Date().toISOString();
  await db.exec(`INSERT INTO store_pos (id, pos_enabled, max_cashiers, updated_at) VALUES (1, ${mode.enabled ? 1 : 0}, ${Number(mode.max) || 0}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET pos_enabled = excluded.pos_enabled, max_cashiers = excluded.max_cashiers, updated_at = excluded.updated_at;`);
}
// The team: staff logins for the admin, each with their own permissions. Any store may have it; 0 = no limit on staff.
export async function readTeam(db) {
  try {
    const result = (
      await db.rows('SELECT team_enabled, max_staff FROM store_team WHERE id = 1')
    )[0];
    return { enabled: !!Number(result?.team_enabled), max: Number(result?.max_staff) || 0 };
  } catch {
    return { enabled: false, max: 0 };
  }
}
export async function writeTeam(db, mode) {
  const now = new Date().toISOString();
  await db.exec(`INSERT INTO store_team (id, team_enabled, max_staff, updated_at) VALUES (1, ${mode.enabled ? 1 : 0}, ${Number(mode.max) || 0}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET team_enabled = excluded.team_enabled, max_staff = excluded.max_staff, updated_at = excluded.updated_at;`);
}
// Pakistan FBR digital invoicing: an extra for stores with a till. The tokens are secret settings, not stored in the database.
export async function readFbr(db) {
  try {
    const result = (await db.rows('SELECT enabled, mode, pos_fee FROM store_fbr WHERE id = 1'))[0];
    return {
      enabled: !!Number(result?.enabled),
      mode: result?.mode || 'mock',
      fee: Number(result?.pos_fee) || 0,
    };
  } catch {
    return { enabled: false, mode: 'mock' };
  }
}
export async function writeFbr(db, item) {
  const now = new Date().toISOString();
  await db.exec(`INSERT INTO store_fbr (id, enabled, mode, pos_fee, updated_at) VALUES (1, ${item.enabled ? 1 : 0}, ${lit(item.mode)}, ${Number(item.fee) || 0}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET enabled = excluded.enabled, mode = excluded.mode, pos_fee = excluded.pos_fee, updated_at = excluded.updated_at;`);
}
// Sales tax: none, federal or provincial (with the province). The owner then edits the rate in the admin.
export async function readTax(db) {
  try {
    const result = (await db.rows('SELECT * FROM store_tax WHERE id = 1'))[0];
    if (!result)
      return { mode: 'none', province: null, rate: 0, includes: true, taxShipping: false };
    return {
      mode: result.mode || 'none',
      province: result.province || null,
      rate: Number(result.rate) || 0,
      includes: !!Number(result.prices_include_tax ?? 1),
      taxShipping: !!Number(result.tax_shipping),
      registrationNo: result.registration_no || '',
      businessName: result.business_name || '',
    };
  } catch {
    return { mode: 'none', province: null, rate: 0, includes: true, taxShipping: false };
  }
}
export async function writeTax(db, item) {
  const now = new Date().toISOString();
  await db.exec(`INSERT INTO store_tax (id, mode, province, rate, prices_include_tax, tax_shipping, registration_no, business_name, updated_at) VALUES (1, ${lit(item.mode)}, ${item.province ? lit(item.province) : 'NULL'}, ${Number(item.rate) || 0}, ${item.includes === false ? 0 : 1}, ${item.taxShipping ? 1 : 0}, ${item.registrationNo ? lit(item.registrationNo) : 'NULL'}, ${item.businessName ? lit(item.businessName) : 'NULL'}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET mode = excluded.mode, province = excluded.province, rate = excluded.rate, prices_include_tax = excluded.prices_include_tax, tax_shipping = excluded.tax_shipping, registration_no = excluded.registration_no, business_name = excluded.business_name, updated_at = excluded.updated_at;`);
}
// Warehouses and the stock ledger: another extra for stores with branches; 0 = no limit on warehouses.
export async function readWarehouses(db) {
  try {
    const result = (
      await db.rows('SELECT enabled, max_warehouses FROM store_warehouse WHERE id = 1')
    )[0];
    return { enabled: !!Number(result?.enabled), max: Number(result?.max_warehouses) || 0 };
  } catch {
    return { enabled: false, max: 0 };
  }
}
export async function writeWarehouses(db, mode) {
  const now = new Date().toISOString();
  await db.exec(`INSERT INTO store_warehouse (id, enabled, max_warehouses, updated_at) VALUES (1, ${mode.enabled ? 1 : 0}, ${Number(mode.max) || 0}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET enabled = excluded.enabled, max_warehouses = excluded.max_warehouses, updated_at = excluded.updated_at;`);
}
// Integrations: couriers (booking through PostEx / TCS / Leopards, or manual) and online payments (JazzCash).
// `allowed` lists the couriers this store may use; an empty list means all of them.
export const COURIER_CHOICES = ['postex', 'tcs', 'leopards'];
export async function readIntegrations(db) {
  try {
    const result = (
      await db.rows(
        'SELECT couriers_enabled, couriers_allowed, payments_enabled FROM store_integrations WHERE id = 1',
      )
    )[0];
    const allowed = String(result?.couriers_allowed || '')
      .split(',')
      .filter((part) => COURIER_CHOICES.includes(part));
    return {
      couriers: !!Number(result?.couriers_enabled),
      allowed: allowed.length ? allowed : COURIER_CHOICES,
      payments: !!Number(result?.payments_enabled),
    };
  } catch {
    return { couriers: false, allowed: COURIER_CHOICES, payments: false };
  }
}
export async function writeIntegrations(db, item) {
  const now = new Date().toISOString();
  const allowed = (item.allowed || []).filter((entry) => COURIER_CHOICES.includes(entry));
  const list = allowed.length === COURIER_CHOICES.length ? '' : allowed.join(',');
  await db.exec(`INSERT INTO store_integrations (id, couriers_enabled, couriers_allowed, payments_enabled, updated_at) VALUES (1, ${item.couriers ? 1 : 0}, ${list ? lit(list) : "''"}, ${item.payments ? 1 : 0}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET couriers_enabled = excluded.couriers_enabled, couriers_allowed = excluded.couriers_allowed, payments_enabled = excluded.payments_enabled, updated_at = excluded.updated_at;`);
}
// A daily cap on shopper requests (0 = none). `today` is what the store has served so far on the current Pakistan day.
const pakistanDay = (ms = Date.now()) => new Date(ms + 5 * 3600000).toISOString().slice(0, 10);
export async function readRequestLimit(db) {
  try {
    const result = (await db.rows('SELECT max_per_day FROM store_request_limit WHERE id = 1'))[0];
    const last = (await db.rows('SELECT day, n FROM request_counts ORDER BY day DESC LIMIT 1'))[0];
    return {
      max: Number(result?.max_per_day) || 0,
      today: last && last.day === pakistanDay() ? Number(last.n) || 0 : 0,
    };
  } catch {
    return { max: 0, today: 0 };
  }
}
export async function writeRequestLimit(db, max) {
  const now = new Date().toISOString();
  await db.exec(`INSERT INTO store_request_limit (id, max_per_day, updated_at) VALUES (1, ${Number(max) || 0}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET max_per_day = excluded.max_per_day, updated_at = excluded.updated_at;`);
}
// Messages between shoppers and staff (the Inbox): an optional extra. `retentionDays`: how long a closed conversation is kept (0 = delete when closed).
// Marketing requests that wait for the service (to invoice, or paid and to start). 0 on a store that has no such table yet.
export async function readMarketingOpen(db) {
  try {
    return (
      Number(
        (
          await db.rows(
            "SELECT COUNT(*) AS n FROM marketing_requests WHERE status IN ('requested', 'paid')",
          )
        )[0]?.n,
      ) || 0
    );
  } catch {
    return 0;
  }
}
export async function readInbox(db) {
  const none = { enabled: false, retentionDays: 30, auto: { order: '', product: '', other: '' } };
  try {
    const result = (await db.rows('SELECT * FROM store_inbox WHERE id = 1'))[0];
    const days = Number(result?.retention_days);
    return {
      enabled: !!Number(result?.enabled),
      retentionDays: Number.isFinite(days) ? days : 30,
      auto: {
        order: result?.auto_order || '',
        product: result?.auto_product || '',
        other: result?.auto_other || '',
      },
    };
  } catch {
    return none;
  }
}
export async function writeInbox(db, item) {
  const now = new Date().toISOString();
  const days = Math.max(0, Math.min(365, Math.round(Number(item.retentionDays)))) || 0;
  const auto = item.auto || {};
  // an empty reply is an empty text, not NULL (lit() writes NULL for ''), because the columns cannot be NULL
  const text = (key) =>
    `'${String(auto[key] || '')
      .trim()
      .slice(0, 1500)
      .replace(/'/g, "''")}'`;
  await db.exec(`INSERT INTO store_inbox (id, enabled, retention_days, auto_order, auto_product, auto_other, updated_at) VALUES (1, ${item.enabled ? 1 : 0}, ${days}, ${text('order')}, ${text('product')}, ${text('other')}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET enabled = excluded.enabled, retention_days = excluded.retention_days, auto_order = excluded.auto_order, auto_product = excluded.auto_product, auto_other = excluded.auto_other, updated_at = excluded.updated_at;`);
  try {
    await db.exec('UPDATE store_version SET n = n + 1 WHERE id = 1;');
  } catch {
    /* an older store without the version table */
  }
}
// Pharmacy prescriptions: a third extra, independent of branches.
export async function readRx(db) {
  try {
    const result = (await db.rows('SELECT rx_enabled FROM store_rx WHERE id = 1'))[0];
    return { enabled: !!Number(result?.rx_enabled) };
  } catch {
    return { enabled: false };
  }
}
export async function writeRx(db, item) {
  const now = new Date().toISOString();
  await db.exec(`INSERT INTO store_rx (id, rx_enabled, updated_at) VALUES (1, ${item.enabled ? 1 : 0}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET rx_enabled = excluded.rx_enabled, updated_at = excluded.updated_at;`);
  // Whether a medicine shows as "prescription needed" depends on this switch, so the store must rebuild what it remembered
  // (the catalogue cache and, in large-shop mode, the search index). Raising the data version tells it to.
  try {
    await db.exec('UPDATE store_version SET n = n + 1 WHERE id = 1;');
  } catch {
    /* an old database without the table keeps working */
  }
}
// Restaurant type: a menu instead of stock. The Console switches it; the store opens and closes its kitchen itself (kept when switched off).
export async function readRestaurant(db) {
  try {
    const result = (
      await db.rows('SELECT enabled, open, prep_minutes FROM store_restaurant WHERE id = 1')
    )[0];
    return {
      enabled: !!Number(result?.enabled),
      open: result ? !!Number(result.open) : true,
      prepMinutes: Number(result?.prep_minutes) || 30,
    };
  } catch {
    return { enabled: false, open: true, prepMinutes: 30 };
  }
}
export async function writeRestaurant(db, item) {
  const now = new Date().toISOString();
  await db.exec(`INSERT INTO store_restaurant (id, enabled, open, prep_minutes, updated_at) VALUES (1, ${item.enabled ? 1 : 0}, 1, 30, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at;`);
  try {
    await db.exec('UPDATE store_version SET n = n + 1 WHERE id = 1;'); // the shop rebuilds what it remembered
  } catch {
    /* an old database without the table keeps working */
  }
}
// Appointments: services booked at a time with a person. The Console switches it; the store sets up its people and rules itself (kept when switched off).
export async function readAppointments(db) {
  try {
    const result = (await db.rows('SELECT enabled FROM store_appointments WHERE id = 1'))[0];
    return { enabled: !!Number(result?.enabled) };
  } catch {
    return { enabled: false };
  }
}
export async function writeAppointments(db, item) {
  const now = new Date().toISOString();
  await db.exec(`INSERT INTO store_appointments (id, enabled, updated_at) VALUES (1, ${item.enabled ? 1 : 0}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at;`);
  try {
    await db.exec('UPDATE store_version SET n = n + 1 WHERE id = 1;'); // the shop rebuilds what it remembered
  } catch {
    /* an old database without the table keeps working */
  }
}
// Time slots: the service provider switches the feature; the store sets up the weeks itself (kept when switched off).
export async function readSlots(db) {
  try {
    const result = (await db.rows('SELECT enabled, windows FROM store_slots WHERE id = 1'))[0];
    let count = 0;
    try {
      count = JSON.parse(result?.windows || '[]').length;
    } catch {
      /* unreadable list counts as none */
    }
    return { enabled: !!Number(result?.enabled), windows: count };
  } catch {
    return { enabled: false, windows: 0 };
  }
}
export async function writeSlots(db, item) {
  const now = new Date().toISOString();
  await db.exec(`INSERT INTO store_slots (id, enabled, updated_at) VALUES (1, ${item.enabled ? 1 : 0}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at;`);
  if (item.tag)
    try {
      await db.exec(`UPDATE store_whatsapp SET tag = ${lit(item.tag)} WHERE id = 1;`);
    } catch {
      /* a store that has not run "Update database" for 0023 yet: messages go out untagged and its own webhook still works */
    }
  try {
    await db.exec('UPDATE store_version SET n = n + 1 WHERE id = 1;');
  } catch {
    /* an old database without the table keeps working */
  }
}
// WhatsApp order messages: the service provider switches the feature on and records each top-up of credits (one credit = one message).
// All the credit sums of this month in ONE query (the Console used to ask five separate questions, each starting wrangler).
const WHATSAPP_RECENT =
  'SELECT kind, credits, note, paid, created_at FROM whatsapp_credits ORDER BY created_at DESC LIMIT 8';
const whatsappSums = (now) => {
  const from = lit(monthStart(now));
  const total = (where) => `COALESCE(SUM(CASE WHEN ${where} THEN credits ELSE 0 END), 0)`;
  return `SELECT COALESCE(SUM(credits), 0) AS balance,
    ${total(`created_at < ${from}`)} AS carried,
    ${total(`created_at >= ${from} AND kind IN ('topup', 'adjust') AND credits > 0`)} AS added,
    ${total(`created_at >= ${from} AND kind = 'use'`)} AS used,
    ${total(`created_at >= ${from} AND kind = 'refund'`)} AS refunded
    FROM whatsapp_credits`;
};
// Credits never expire; what is left at month end carries over. The numbers are for this calendar month in Pakistan time.
export async function readWhatsapp(db) {
  const empty = {
    enabled: false,
    balance: 0,
    carried: 0,
    added: 0,
    used: 0,
    sent: 0,
    month: '',
    recent: [],
  };
  try {
    const now = new Date();
    const row = (await db.rows('SELECT enabled FROM store_whatsapp WHERE id = 1'))[0];
    const sums = (await db.rows(whatsappSums(now)))[0] || {};
    const [balance, carried, added, usedRaw, refunded] = [
      Number(sums.balance || 0),
      Number(sums.carried || 0),
      Number(sums.added || 0),
      Number(sums.used || 0),
      Number(sums.refunded || 0),
    ];
    const used = Math.max(0, -usedRaw - refunded);
    return {
      enabled: !!Number(row?.enabled),
      balance,
      carried,
      added,
      used,
      sent: used,
      month: now.toLocaleString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Karachi',
      }),
      recent: (await db.rows(WHATSAPP_RECENT)).map((item) => ({
        ...item,
        credits: Number(item.credits),
        paid: item.paid == null ? null : Number(item.paid),
      })),
    };
  } catch {
    return empty; // the store has not been updated yet
  }
}
export async function writeWhatsapp(db, item) {
  const now = new Date().toISOString();
  await db.exec(`INSERT INTO store_whatsapp (id, enabled, updated_at) VALUES (1, ${item.enabled ? 1 : 0}, ${lit(now)})
    ON CONFLICT (id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at;`);
  try {
    await db.exec('UPDATE store_version SET n = n + 1 WHERE id = 1;');
  } catch {
    /* an old database without the table keeps working */
  }
}
// Adds credits the store paid for. `paid` is the money received (for the record); `credits` is what it bought.
export async function addWhatsappCredits(db, { credits, paid, note, id }) {
  await db.exec(
    `INSERT INTO whatsapp_credits (id, kind, credits, note, paid, created_at) VALUES (${lit(id)}, 'topup', ${Number(credits)}, ${lit(note || null)}, ${paid == null ? 'NULL' : Number(paid)}, ${lit(new Date().toISOString())});`,
  );
}
export async function readUsage(db) {
  const callback = async (text) =>
    Number((await db.rows(`SELECT COUNT(*) AS n FROM ${text}`))[0]?.n || 0);
  let branches = 0;
  try {
    branches = await callback('branches');
  } catch {
    /* not created yet */
  }
  let cashiers = 0;
  try {
    cashiers = await callback('pos_cashiers');
  } catch {
    /* not created yet */
  }
  let staff = 0;
  try {
    staff = await callback('team_members');
  } catch {
    /* not created yet */
  }
  let warehouses = 0;
  try {
    warehouses = await callback('warehouses');
  } catch {
    /* not created yet */
  }
  try {
    return {
      products: await callback('products'),
      variants: await callback('product_variants'),
      categories: await callback('categories'),
      promotions: await callback('discounts'),
      branches,
      cashiers,
      staff,
      warehouses,
    };
  } catch {
    return null;
  }
}
