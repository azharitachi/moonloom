// Adding or updating a store is two steps: a code is emailed, and the action happens only with that code.
// Runs the real Console server with a pretend mail service. The actions only get as far as the check, so no store is touched.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const sent = [];
const fakeResend = createServer((req, res) => {
  let text = '';
  req.on('data', (part) => (text += part));
  req.on('end', () => {
    sent.push(JSON.parse(text));
    res.setHeader('content-type', 'application/json');
    res.end('{"id":"1"}');
  });
});
await new Promise((resolve) => fakeResend.listen(4798, '127.0.0.1', resolve));
const dir = mkdtempSync(join(tmpdir(), 'stepup-'));
const PORT = 4799;
const env = {
  ...process.env,
  CONSOLE_DB_FILE: join(dir, 'console.db'),
  MOONLOOM_ROLES_TEST: '1',
  MOONLOOM_OWNER: 'owner@x.com',
  MOONLOOM_CLOUD: '',
  MOONLOOM_STEPUP: '',
  RESEND_API_BASE: 'http://127.0.0.1:4798',
};
Object.assign(process.env, env);
const db = await import('../../scripts/lib/db.mjs');
db.put('customer', 'acme', {
  slug: 'acme',
  name: 'Acme Traders',
  adminEmail: 'a@a.com',
  driver: 'd1',
  preset: 'general',
});
db.put('setting', 'main', {
  bill_business: 'Acme Co',
  bill_email: 'billing@acme.test',
  resendKey: 're_test',
});
const child = spawn(process.execPath, ['console/server/index.mjs', `--port=${PORT}`, '--no-open'], {
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let key = '';
await new Promise((resolve, reject) => {
  child.stdout.on('data', (part) => {
    const match = /#([a-f0-9]{20,})/.exec(String(part));
    if (match) {
      key = match[1];
      resolve();
    }
  });
  child.on('exit', () => reject(new Error('console did not start')));
  setTimeout(() => reject(new Error('console start timed out')), 15000);
});
const call = async (method, path, body, confirm = null) => {
  const res = await fetch(`http://127.0.0.1:${PORT}${path}`, {
    method,
    headers: {
      'x-console-key': key,
      'x-console-user': 'owner@x.com',
      'x-console-role': 'owner',
      'content-type': 'application/json',
      ...(confirm ? { 'x-confirm-id': confirm.id, 'x-confirm-code': confirm.code } : {}),
    },
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
  });
  return { ...(await res.json().catch(() => ({}))), status: res.status };
};
let count = 0;
const ok = (name, cond, extra = '') => {
  assert.ok(cond, `${name} ${extra}`);
  count += 1;
  console.log('  ok', name);
};
const codeOf = (mail) => /Your code is (\d{6})/.exec(mail.text)[1];

try {
  const first = await call('POST', '/api/customers/acme/update', {});
  ok(
    'updating a store first asks for a code and emails it',
    first.status === 428 &&
      first.code === 'code_required' &&
      first.id &&
      /^o•+@x\.com$/.test(first.sentTo) &&
      sent.length === 1 &&
      sent[0].to === 'owner@x.com' &&
      /Acme Traders/.test(sent[0].text),
    JSON.stringify(first),
  );
  const code = codeOf(sent[0]);
  ok('the code is not in the answer to the page', !JSON.stringify(first).includes(code));

  const wrong = await call(
    'POST',
    '/api/customers/acme/update',
    {},
    { id: first.id, code: code === '000000' ? '111111' : '000000' },
  );
  ok(
    'a wrong code is refused and counted',
    wrong.status === 403 && /4 tries left/.test(wrong.error),
    JSON.stringify(wrong),
  );

  const other = await call('POST', '/api/customers/other/update', {}, { id: first.id, code });
  ok(
    'the code works only for the request it was sent for',
    other.status !== 200 && !/job/.test(JSON.stringify(other)),
  );
  const body = await call('POST', '/api/onboard', { name: 'New store' }, { id: first.id, code });
  ok(
    'not for another action either',
    body.status === 403 && /something else/.test(body.error),
    JSON.stringify(body),
  );

  const right = await call('POST', '/api/customers/acme/update', {}, { id: first.id, code });
  ok(
    'the right code lets the update start',
    right.status === 200 && !!right.job,
    JSON.stringify(right),
  );
  const reuse = await call('POST', '/api/customers/acme/update', {}, { id: first.id, code });
  ok(
    'a code works once',
    reuse.status === 403 && /expired/.test(reuse.error),
    JSON.stringify(reuse),
  );

  const add = await call('POST', '/api/onboard', { name: 'New store' });
  ok(
    'adding a store asks for a code too',
    add.status === 428 && sent.length === 2 && /New store/.test(sent[1].text),
  );
  let last = add;
  for (let index = 0; index < 5; index += 1)
    last = await call(
      'POST',
      '/api/onboard',
      { name: 'New store' },
      { id: add.id, code: '000001' },
    );
  const dead = await call(
    'POST',
    '/api/onboard',
    { name: 'New store' },
    { id: add.id, code: codeOf(sent[1]) },
  );
  ok(
    'five wrong tries cancel the code: even the right one no longer works',
    /Too many/.test(last.error) && dead.status === 403,
    JSON.stringify([last, dead]),
  );

  // switching a store off, deleting it and changing its settings need the code too
  for (const [path, body] of [
    ['/api/customers/acme/expire', {}],
    ['/api/customers/acme/delete', { confirm: 'Acme' }],
    ['/api/customers/acme/env', { changes: {} }],
  ]) {
    const guarded = await call('POST', path, body);
    ok(
      `${path.split('/').pop()} asks for a code`,
      guarded.status === 428 && guarded.code === 'code_required',
      JSON.stringify(guarded),
    );
  }

  const looking = await call('GET', '/api/customers/acme');
  ok('looking at a store needs no code', looking.status === 200);

  db.put('setting', 'main', {});
  console.log(`\nstepup: ${count} checks passed`);
} catch (error) {
  console.error('\nFAILED:', error.message);
  process.exitCode = 1;
} finally {
  child.kill();
  fakeResend.close();
  rmSync(dir, { recursive: true, force: true });
}
