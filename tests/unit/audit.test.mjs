// Runs the real Console and checks its audit trail: every change is written down with who, what, when and from where,
// refused tries are written too, secrets never are, and sales partners cannot read the trail.
// With --keep the Console stays up (for screenshots).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'roles-'));
const PORT = 4796;
const env = {
  ...process.env,
  CONSOLE_DB_FILE: join(dir, 'console.db'),
  MOONLOOM_ROLES_TEST: '1',
  MOONLOOM_OWNER: 'owner@x.com',
  MOONLOOM_CLOUD: '',
};
Object.assign(process.env, env);
const db = await import('../../scripts/lib/db.mjs');
for (const slug of ['acme', 'beta'])
  db.put('customer', slug, {
    slug,
    name: slug === 'acme' ? 'Acme Traders' : 'Beta Mart',
    adminEmail: 'a@a.com',
    driver: 'd1',
    preset: 'general',
  });
db.put('customer', 'acme', { ...db.get('customer', 'acme'), createdBy: 'm@x.com' });
for (const [id, slug, total] of [
  ['aaa111', 'acme', 100],
  ['bbb222', 'beta', 900],
])
  db.put('invoice', id, {
    id,
    slug,
    no: `INV-${id}`,
    customer: slug,
    status: 'sent',
    total,
    due: '2027-01-01',
    currency: 'Rs.',
    lines: [],
    history: [],
  });
db.put('team', 'a@x.com', { role: 'admin', hash: 'x', added: '' });
db.put('team', 'm@x.com', { role: 'manager', hash: 'x', added: '' });
// the sales partner has already signed the agreement (signing itself is from email and is tested in roles and esign)
const teamData = await import('../../console/server/lib/teamdata.mjs');
teamData.saveAgreement({ title: 'Sales partner agreement', text: 'x '.repeat(200) }); // the same text the test saves again later, so the signature stays valid
teamData.sign({
  email: 'm@x.com',
  name: 'M Partner',
  accept: true,
  via: 'email',
});

const child = spawn(process.execPath, ['console/server/index.mjs', `--port=${PORT}`, '--no-open'], {
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let key = '';
await new Promise((res, rej) => {
  child.stdout.on('data', (event) => {
    const match = /#([a-f0-9]{20,})/.exec(String(event));
    if (match) {
      key = match[1];
      res();
    }
  });
  child.on('exit', () => rej(new Error('console did not start')));
  setTimeout(() => rej(new Error('console start timed out')), 15000);
});
const stderr = [];
child.stderr.on('data', (event) => stderr.push(String(event)));

const as = (email, role) => async (method, path, body) => {
  const res = await fetch(`http://127.0.0.1:${PORT}${path}`, {
    method,
    headers: {
      'x-console-key': key,
      'x-console-user': email,
      'x-console-role': role,
      'content-type': 'application/json',
      'x-console-ip': '10.1.2.3',
    },
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  return { ...data, jobStatus: data.status, status: res.status };
};
const owner = as('owner@x.com', 'owner');
const admin = as('a@x.com', 'admin');
const mgr = as('m@x.com', 'manager');
let count = 0;
const ok = (name, cond, extra = '') => {
  assert.ok(cond, `${name} ${extra}`);
  count++;
  console.log('  ok', name);
};

try {
  await owner('POST', '/api/team/add', { email: 'new@x.com' });
  await admin('PUT', '/api/agreements', {
    title: 'Sales partner agreement',
    text: 'x '.repeat(200),
  });
  await admin('POST', '/api/billing/invoices/bbb222/void', {});
  await mgr('POST', '/api/team/add', {
    email: 'evil@x.com',
    role: 'admin',
    password: 'Another-Secret-123',
  });
  await mgr('POST', '/api/customers/acme/limits', { maxProducts: 500 });
  await owner('GET', '/api/customers');
  const currentOwner = await owner('GET', '/api/audit');
  const find = (re, by = '') =>
    currentOwner.entries.find((entry) => re.test(entry.what) && (!by || entry.by === by));
  ok(
    'changes are recorded with who and role',
    find(/Added a person/, 'owner@x.com')?.role === 'owner',
  );
  ok(
    'the address the person came from is recorded',
    find(/Added a person/, 'owner@x.com')?.ip === '10.1.2.3',
  );
  ok(
    'an admin change is recorded under the admin',
    find(/Changed the sales partner agreement/, 'a@x.com')?.by === 'a@x.com',
  );
  const denied = currentOwner.entries.find(
    (entry) =>
      entry.by === 'm@x.com' && entry.result === 'denied' && /Added a person/.test(entry.what),
  );
  ok(
    'a refused try by a sales partner is recorded as not allowed',
    !!denied && /Added a person/.test(denied.what),
  );
  const req = currentOwner.entries.find(
    (entry) => entry.by === 'm@x.com' && entry.result === 'approval',
  );
  ok(
    'a change sent for approval is recorded as such, with the store',
    !!req && req.store === 'acme',
    JSON.stringify(req),
  );
  ok('looking is not recorded', !currentOwner.entries.some((entry) => entry.method === 'GET'));
  ok(
    'passwords never reach the trail',
    !JSON.stringify(currentOwner).match(/SuperSecret|Another-Secret|password:/i),
  );
  ok('newest first', currentOwner.entries[0].at >= currentOwner.entries.at(-1).at);
  const currentMgr = await mgr('GET', '/api/audit');
  ok('a sales partner cannot read the audit trail', currentMgr.status === 403);
  console.log(`\naudit: ${count} checks passed`);
  if (process.argv.includes('--keep')) {
    console.log(`KEPT http://127.0.0.1:${PORT}/#${key}`);
    await new Promise(() => {});
  }
} catch (error) {
  console.error('\nFAILED:', error.message, '\n', stderr.join('').slice(-1500));
  process.exitCode = 1;
} finally {
  child.kill();
  rmSync(dir, { recursive: true, force: true });
}
