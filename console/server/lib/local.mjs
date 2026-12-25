// Runs customers' PRACTICE stores on this computer, several at once, each on its own address (http://localhost:88xx).
// Used by the eStore Operations Console. A practice store keeps its data in its own local database, so starting and stopping it never
// loses anything. Live stores are not run here: they already run on Cloudflare.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { UserError, root, run, tool } from '../../../scripts/lib/subscription-core.mjs';
import { updateCustomer } from '../../../scripts/lib/customers.mjs';
import * as ops from '../../../scripts/lib/ops/index.mjs';
import { writeLocalEnvFile } from '../../../scripts/lib/envvars.mjs';

const FIRST_PORT = 8801;
const ended = new Map(); // slug -> last lines of a store that stopped, so you can see why
const running = new Map(); // slug -> { child, port, url, startedAt, lines, name }
// eslint-disable-next-line no-control-regex -- matching terminal colour codes on purpose
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

const portFree = (port) =>
  new Promise((ok) => {
    const server = createServer();
    server.once('error', () => ok(false));
    server.listen(port, '127.0.0.1', () => server.close(() => ok(true)));
  });
async function freePort() {
  const used = new Set([...running.values()].map((item) => item.port));
  for (let counter = FIRST_PORT; counter < FIRST_PORT + 200; counter++)
    if (!used.has(counter) && (await portFree(counter)) && (await portFree(counter + 1000)))
      return counter;
  throw new UserError('No free port found for another local store. Stop one first.');
}

export const canRunHere = (rec) => !rec.remote && rec.driver !== 'pg';
export const isRunning = (slug) => running.has(slug);
export const listLocal = () =>
  [...running.entries()].map(([slug, result]) => ({
    slug,
    port: result.port,
    url: result.url,
    startedAt: result.startedAt,
  }));
export const logOf = (slug) => (running.get(slug)?.lines || ended.get(slug) || []).slice(-400);

export async function startLocal(rec, log = () => {}) {
  if (process.env.MOONLOOM_CLOUD === '1')
    throw new UserError(
      'Practice stores do not run in the online console. Use the console on your own computer for those.',
    );
  if (!canRunHere(rec))
    throw new UserError(
      `${rec.name} is a live store: it already runs online. Use its address instead.`,
    );
  if (running.has(rec.slug)) {
    log('Already running.');
    return listLocal().find((item) => item.slug === rec.slug);
  }
  const config = rec.config || `wrangler.${rec.slug}.toml`;
  if (!existsSync(join(root, config)))
    throw new UserError(`The settings file ${config} is missing, so this store cannot start here.`);
  log('Making sure the database is up to date…');
  await ops.migrate(rec, () => {});
  if (!existsSync(join(root, 'web/dist/index.html'))) {
    log('Building the shop for the first time (about a minute)…');
    await run('npm', ['--prefix', 'web', 'run', 'build'], { log: () => {} });
  }
  // a fixed secret per store, so people stay signed in when the store is restarted
  const secret =
    rec.localSecret ||
    createHash('sha256').update(`${rec.slug}:${Math.random()}:${Date.now()}`).digest('hex');
  if (!rec.localSecret) updateCustomer(rec.slug, { localSecret: secret });
  const envFile = writeLocalEnvFile(rec.slug); // this store's own settings, if any
  const port = await freePort();
  log(`Starting on port ${port}…`);
  const currentTool = tool('npx', [
    'wrangler',
    'dev',
    '-c',
    config,
    '--port',
    String(port),
    '--ip',
    '127.0.0.1',
    '--inspector-port',
    String(port + 1000),
    ...(envFile ? ['--env-file', envFile] : []),
    '--var',
    `JWT_SECRET:${secret}`,
    '--var',
    'DB_DRIVER:d1',
    '--var',
    'ORDER_LIMIT_PER_HOUR:0',
    '--var',
    'GUARD_ADMIN_WRITES:on',
    '--var',
    'GUARD_ORDERS:on',
    '--var',
    'LOG_REQUESTS:on',
  ]);
  const child = spawn(currentTool.cmd, currentTool.args, {
    cwd: root,
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', WRANGLER_SEND_METRICS: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: currentTool.shell,
    windowsHide: true,
    detached: process.platform !== 'win32',
  });
  const url = `http://localhost:${port}`;
  const entry = { child, port, url, startedAt: Date.now(), lines: [], name: rec.name };
  running.set(rec.slug, entry);
  const feed = (data) => {
    for (const part of String(data).replace(ANSI, '').split('\n'))
      if (part.trim()) {
        entry.lines.push(part.trimEnd());
        if (entry.lines.length > 800) entry.lines.shift();
        console.log(`[${rec.slug}] ${part.trimEnd()}`);
      }
  };
  ended.delete(rec.slug);
  child.stdout.on('data', feed);
  child.stderr.on('data', feed);
  let exited = false;
  child.on('exit', (code) => {
    exited = true;
    entry.lines.push(`— the store stopped${code ? ` (exit code ${code})` : ''} —`);
    ended.set(rec.slug, entry.lines);
    if (running.get(rec.slug) === entry) running.delete(rec.slug);
  });
  child.on('error', () => {
    exited = true;
    running.delete(rec.slug);
  });
  for (let index = 0; index < 90; index++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    if (exited)
      throw new UserError(`The store stopped while starting:\n${entry.lines.slice(-4).join('\n')}`);
    try {
      if ((await fetch(`${url}/api/app-token`, { method: 'POST', headers: { origin: url } })).ok) {
        log(`Ready at ${url}`);
        return { slug: rec.slug, port, url, startedAt: entry.startedAt };
      }
    } catch {
      /* not up yet */
    }
  }
  stopLocal(rec.slug);
  throw new UserError(`The store did not start in time:\n${entry.lines.slice(-4).join('\n')}`);
}

export function stopLocal(slug) {
  const result = running.get(slug);
  if (!result) return false;
  running.delete(slug);
  try {
    process.platform === 'win32'
      ? spawn('taskkill', ['/pid', String(result.child.pid), '/T', '/F'])
      : process.kill(-result.child.pid, 'SIGTERM');
  } catch {
    try {
      result.child.kill('SIGTERM');
    } catch {
      /* gone */
    }
  }
  return true;
}
export const stopAll = () => [...running.keys()].forEach(stopLocal);
