// Starts a throw-away copy of the app and runs the browser tests (tests/e2e/main.mjs) against it.
//
//   node tests/e2e/run.mjs                          build, create an EMPTY test database in .e2e-state, start the server, run all tests, stop
//   node tests/e2e/console.mjs                  only the operator Console tests (tests/e2e/console.mjs)
//   node tests/e2e/run.mjs --headed              watch the browser while it works
//   node tests/e2e/run.mjs --only=shop,checkout  run only some sections (sections build on each other: run `import` first)
//   node tests/e2e/run.mjs --serve                    do the set-up, then leave the empty test server running (http://localhost:8799)
//                                        so you can try the app by hand; Ctrl+C stops it
// Environment variables
//   E2E_PORT          server port (default 8799)
//   ADMIN_EMAIL, ADMIN_PASSWORD   the test admin (defaults: the seeded admin)
// Your own data is never touched: everything lives in .e2e-state/ and is rebuilt on every run.
// First time only:  playwright install chromium   (downloads the Chromium the tests drive)
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { helpIfAsked } from '../../scripts/lib/help.mjs';
import { startFakeShopify } from '../../scripts/lib/fake-shopify.mjs';

helpIfAsked(import.meta.url);

const port = process.env.E2E_PORT || '8799';
const state = '.e2e-state';
const passthrough = process.argv.slice(2);
// Which stage was running when the run ended badly; scripts/e2e-summary.mjs shows it in the GitHub run summary.
let stage = 'starting';
for (const old of ['results', 'console-results', 'stage'])
  rmSync(`e2e-report/${old}.json`, { force: true }); // never report the results of an earlier run
process.on('exit', (code) => {
  mkdirSync('e2e-report', { recursive: true });
  if (code) writeFileSync('e2e-report/stage.json', JSON.stringify({ stage, code }));
  else rmSync('e2e-report/stage.json', { force: true });
});
const sh = (cmd, args, env = {}) => {
  const currentSpawnSync = spawnSync(cmd, args, {
    stdio: 'inherit',
    env: { ...process.env, ...env },
    shell: process.platform === 'win32',
  });
  if (currentSpawnSync.status !== 0) {
    console.error(`\n"${cmd} ${args.join(' ')}" failed`);
    process.exit(currentSpawnSync.status || 1);
  }
};

stage = 'building the web app';
console.log('▸ building the web app');
sh('npm', ['--prefix', 'web', 'run', 'build']);

stage = 'creating the test database';
console.log('▸ creating an empty test database');
rmSync(state, { recursive: true, force: true });
sh('node', ['scripts/seed.mjs', '--empty']);
sh('npx', ['wrangler', 'd1', 'migrations', 'apply', 'moonloom', '--local', '--persist-to', state]);
sh('npx', [
  'wrangler',
  'd1',
  'execute',
  'moonloom',
  '--local',
  '--persist-to',
  state,
  '--file',
  'db/seed.sql',
]);

// The other sections run as a store with courier booking and online payments switched on (the service owner's choice at set-up);
// the 'integrations' section switches them off and on again to check the manual courier flow.
sh('npx', [
  'wrangler',
  'd1',
  'execute',
  'moonloom',
  '--local',
  '--persist-to',
  state,
  '--command',
  "UPDATE store_integrations SET couriers_enabled = 1, payments_enabled = 1, updated_at = '2026-01-01T00:00:00.000Z' WHERE id = 1;",
]);

stage = 'starting the server';
// A stand-in for Resend: remembers every email the app tries to send, so the tests can read them (GET /_sent).
const mailPort = Number(port) - 1;
const sent = [];
const mailServer = createServer((req, res) => {
  if (req.method === 'GET') {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(sent));
    return;
  }
  let body = '';
  req.on('data', (event) => {
    body += event;
  });
  req.on('end', () => {
    try {
      sent.push(JSON.parse(body));
    } catch {
      /* ignore */
    }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ id: `mock-${sent.length}` }));
  });
});
mailServer.listen(mailPort);
// a pretend Shopify store for the "move from another shop" tests
const shop = await startFakeShopify({ port: Number(port) - 2 });

stage = 'starting the server';
console.log(`▸ starting the server on port ${port}`);
const server = spawn(
  'npx',
  [
    'wrangler',
    'dev',
    '--port',
    port,
    '--persist-to',
    state,
    '--var',
    'JWT_SECRET:e2e-secret-e2e-secret-e2e-secret',
    '--var',
    'DB_DRIVER:d1',
    '--var',
    // The tests change the database directly, behind the API's back, so the server must not keep answers in memory.
    // `--serve` (a server to try by hand, or to measure with scripts/profile-api.mjs) uses the real setting.
    `CACHE_TTL_SECONDS:${passthrough.includes('--serve') ? '30' : '0'}`,
    '--var',
    'ORDER_LIMIT_PER_HOUR:0',
    '--var',
    'GUARD_ADMIN_WRITES:on',
    '--var',
    'GUARD_ORDERS:on',
    '--var',
    // WhatsApp: pretend to send (no Meta call); a number ending in 9999 is "refused". The secret and check word are for the delivery-report address.
    'WHATSAPP_STUB:1',
    '--var',
    'WHATSAPP_APP_SECRET:e2e-wa-secret',
    '--var',
    'WHATSAPP_VERIFY_TOKEN:e2e-wa-verify',
    '--var',
    'RESEND_API_KEY:e2e-mail',
    '--var',
    `RESEND_API_URL:http://localhost:${mailPort}/emails`,
    '--var',
    `SHOPIFY_API_BASE:${shop.base}`,
    '--var',
    `MIGRATE_IMAGE_HOSTS:${new URL(shop.base).host}`,
    ...(process.env.E2E_CATALOG_MODE
      ? ['--var', `CATALOG_MODE:${process.env.E2E_CATALOG_MODE}`]
      : []), // E2E_CATALOG_MODE=indexed tries large-shop mode
  ],
  { stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' },
);
let log = '';
server.stdout.on('data', (event) => {
  log += event;
});
server.stderr.on('data', (event) => {
  log += event;
});
if (process.env.E2E_LOG) {
  server.stdout.on('data', (event) => process.stdout.write(event));
  server.stderr.on('data', (event) => process.stdout.write(event));
} // E2E_LOG=1: show the server's own output
const testRuns = new Set(); // the test programs below; they must not outlive this one (their browser would stay open)
const stop = () => {
  for (const proc of [server, ...testRuns]) {
    try {
      proc.kill('SIGTERM');
    } catch {
      /* already gone */
    }
  }
};
process.on('exit', stop);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    stop();
    process.exit(130);
  });

const base = `http://localhost:${port}`;
let ready = false;
for (let index = 0; index < 60 && !ready; index++) {
  await new Promise((resolve) => setTimeout(resolve, 1000));
  try {
    ready = (await fetch(`${base}/api/app-token`, { method: 'POST', headers: { origin: base } }))
      .ok;
  } catch {
    /* not up yet */
  }
}
if (!ready) {
  console.error(`Server did not start:\n${log.slice(-2000)}`);
  stop();
  process.exit(1);
}

if (passthrough.includes('--serve')) {
  console.log(
    `\nTest server ready at ${base} (empty store, admin ${process.env.ADMIN_EMAIL || 'admin@moonloom.pk'} / ${process.env.ADMIN_PASSWORD || 'ChangeMe123!'}). Press Ctrl+C to stop.`,
  );
  await new Promise(() => {});
}
stage = 'running the shop browser tests';
console.log('▸ running the browser tests\n');
// not spawnSync: the mail stand-in above lives in this process and must keep answering while the tests run
const status = await new Promise((resolve) => {
  const child = spawn('node', ['tests/e2e/main.mjs', ...passthrough], {
    stdio: 'inherit',
    env: {
      ...process.env,
      E2E_URL: base,
      E2E_STATE: state,
      E2E_MAIL: `http://localhost:${mailPort}`,
    },
  });
  testRuns.add(child);
  child.on('exit', (code) => resolve(code));
});
mailServer.close();
await shop.close();
stop();
// then the operator Console, which has its own server and browser tests (skipped when only some shop sections were asked for)
let consoleStatus = 0;
if (status === 0 && !passthrough.some((arg) => arg.startsWith('--only='))) {
  stage = 'running the Console browser tests';
  console.log('\n▸ running the Console browser tests\n');
  consoleStatus = await new Promise((resolve) => {
    const child = spawn('node', ['tests/e2e/console.mjs', ...passthrough], { stdio: 'inherit' });
    testRuns.add(child);
    child.on('exit', (code) => resolve(code));
  });
}
process.exit(status || consoleStatus || 0);
