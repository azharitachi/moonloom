// Checks the online console's sign-in gate (cloud/worker.js, run locally with wrangler dev) and the console's online mode.
//   node tests/unit/cloud.test.mjs
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, pbkdf2Sync, createHmac } from 'node:crypto';
import { root, run } from '../../scripts/lib/subscription-core.mjs';
import {
  addAdmin,
  removeAdmin,
  resetPassword,
  makePassword,
  AdminError,
} from '../../scripts/lib/admins.mjs';

const DBFILE = join(mkdtempSync(join(tmpdir(), 'mltestdb-')), 'console.db');
process.env.CONSOLE_DB_FILE = DBFILE; // never touch the real console database
let pass = 0;
let failN = 0;
const ok = (item, match) => {
  item ? pass++ : failN++;
  console.log(`${item ? '✓' : '✗'} ${match}`);
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const procs = [];
const stopAll = () =>
  procs.forEach((proc) => {
    try {
      process.kill(-proc.pid, 'SIGTERM');
    } catch {
      try {
        proc.kill('SIGTERM');
      } catch {
        /* gone */
      }
    }
  });
process.on('exit', stopAll);

// a fake email service that remembers the last code
let lastMail = null;
const mail = createServer((req, res) => {
  let content = '';
  req.on('data', (event) => {
    content += event;
  });
  req.on('end', () => {
    lastMail = JSON.parse(content);
    res.end('{"id":"x"}');
  });
});
await new Promise((resolve) => mail.listen(0, '127.0.0.1', resolve));
const MAIL = `http://127.0.0.1:${mail.address().port}/emails`;

// ---- the gate ------------------------------------------------------------------------------------------------------------------
const dir = mkdtempSync(join(tmpdir(), 'mlgate-'));
const salt = randomBytes(16);
const PASSWORD = 'correct horse battery';
const hash = `pbkdf2$100000$${salt.toString('hex')}$${pbkdf2Sync(PASSWORD, salt, 100000, 32, 'sha256').toString('hex')}`;
const cfg = join(root, 'cloud/wrangler.test.generated.toml');
writeFileSync(
  cfg,
  `name = "gate-test"
main = "worker.js"
compatibility_date = "2025-09-01"
compatibility_flags = ["nodejs_compat", "enable_ctx_exports"]
[[durable_objects.bindings]]
name = "CONSOLE"
class_name = "ConsoleContainer"
[[durable_objects.bindings]]
name = "GATE"
class_name = "Gate"
[[migrations]]
tag = "v1"
new_sqlite_classes = ["ConsoleContainer", "Gate"]
[[r2_buckets]]
binding = "STATE"
bucket_name = "test-state"
[[d1_databases]]
binding = "DB"
database_name = "test-db"
database_id = "00000000-0000-0000-0000-000000000000"
migrations_dir = "../console/migrations"
`,
);
const PORT = 9100 + Math.floor(Math.random() * 800);
const vars = {
  ADMIN_EMAIL: 'boss@example.com',
  PASSWORD_HASH: hash,
  SESSION_SECRET: 'sess'.repeat(10),
  GATE_SECRET: 'gate'.repeat(10),
  RESEND_API_KEY: 're_test',
  MAIL_FROM: 'x <x@example.com>',
  CF_API_TOKEN: 't',
  CF_ACCOUNT_ID: 'a',
  RESEND_URL: MAIL,
};
// a partner added with cloud:admins: the list sits in the storage bucket, next to the owner login
const PARTNER_PW = 'partner password 123';
const added = addAdmin([], 'Partner@Example.com', PARTNER_PW);
ok(added.list[0].email === 'partner@example.com', 'an added partner is stored in lower case');
ok(!JSON.stringify(added.list).includes(PARTNER_PW), 'the list holds a hash, never the password');
ok(
  makePassword().length === 19 && makePassword() !== makePassword(),
  'a made-up password is long and different each time',
);
let threw = 0;
for (const item of [
  () => addAdmin(added.list, 'partner@example.com', 'another long password'),
  () => addAdmin([], 'not-an-email'),
  () => addAdmin([], 'x@example.com', 'short'),
  () => removeAdmin([], 'nobody@example.com'),
  () => resetPassword([], 'nobody@example.com'),
])
  try {
    item();
  } catch (error) {
    if (error instanceof AdminError) threw++;
  }
ok(threw === 5, 'duplicates, bad emails, short passwords and unknown people are refused');
ok(removeAdmin(added.list, 'partner@example.com').list.length === 0, 'a partner can be removed');
const persist = ['--local', '--persist-to', join(dir, 'p'), '-c', cfg];
await run('npx', ['wrangler', 'd1', 'migrations', 'apply', 'test-db', ...persist], {
  env: { CI: '1' },
});
const row = added.list[0];
await run(
  'npx',
  [
    'wrangler',
    'd1',
    'execute',
    'test-db',
    ...persist,
    '--command',
    `INSERT INTO admins (email, hash, added) VALUES ('${row.email}', '${row.hash}', '${row.added}')`,
  ],
  { env: { CI: '1' } },
);
await run(
  'npx',
  [
    'wrangler',
    'd1',
    'execute',
    'test-db',
    ...persist,
    '--command',
    `INSERT INTO admins (email, hash, added, role, must_change) VALUES ('newbie@example.com', '${row.hash}', '${row.added}', 'manager', 1)`,
  ],
  { env: { CI: '1' } },
);
const gate = spawn(
  'npx',
  [
    'wrangler',
    'dev',
    '-c',
    cfg,
    '--port',
    String(PORT),
    '--persist-to',
    join(dir, 'p'),
    ...Object.entries(vars).flatMap(([key, value]) => ['--var', `${key}:${value}`]),
  ],
  {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
  },
);
procs.push(gate);
let glog = '';
gate.stdout.on('data', (event) => {
  glog += event;
});
gate.stderr.on('data', (event) => {
  glog += event;
});
const base = `http://127.0.0.1:${PORT}`;
for (let index = 0; index < 60; index++) {
  try {
    await fetch(`${base}/`);
    break;
  } catch {
    await wait(1000);
  }
  if (index === 59) {
    console.log(glog.slice(-1500));
    process.exit(1);
  }
}

const post = (path, body, headers = {}) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
let response = await fetch(`${base}/`);
let text = await response.text();
ok(
  response.status === 200 && text.includes('Sign in') && !text.includes('Sign out'),
  'a visitor sees only the sign-in page',
);
response = await fetch(`${base}/api/customers`);
ok(response.status === 401, 'the console API refuses a visitor');
response = await post('/_auth/login', { email: 'boss@example.com', password: 'nope-nope-nope' });
ok(response.status === 401, 'wrong password is refused');
ok(lastMail === null, 'no code is emailed after a wrong password');
response = await post('/_auth/login', { email: 'other@example.com', password: PASSWORD });
ok(response.status === 401, 'wrong email is refused');
response = await post(
  '/_auth/login',
  { email: 'boss@example.com', password: PASSWORD },
  { origin: 'https://evil.example' },
);
ok(response.status === 403, 'sign-in from another website is refused');
response = await post('/_auth/login', { email: 'Boss@Example.com', password: PASSWORD });
let data = await response.json();
ok(
  response.status === 200 &&
    data.token &&
    /@example\.com$/.test(data.sentTo) &&
    !data.sentTo.includes('boss'),
  'right email + password emails a code (address is masked)',
);
const code = (lastMail?.text || '').match(/is (\d{6})/)?.[1];
ok(
  !!code && lastMail.to[0] === 'boss@example.com' && lastMail.subject.includes(code),
  'the code arrived at the operator email',
);
response = await post('/_auth/verify', {
  token: data.token,
  code: code === '000000' ? '111111' : '000000',
});
ok(response.status === 401, 'a wrong code is refused');
response = await post('/_auth/verify', { token: data.token, code });
const loginSetCookie = response.headers.get('set-cookie') || '';
const cookie = loginSetCookie.split(';')[0];
ok(
  response.status === 200 &&
    cookie.startsWith('mc_session=') &&
    /HttpOnly/.test(response.headers.get('set-cookie')) &&
    /SameSite=Strict/.test(response.headers.get('set-cookie')),
  'the right code signs in (secure cookie)',
);
response = await post('/_auth/verify', { token: data.token, code });
ok(response.status === 401, 'a code works only once');
response = await fetch(`${base}/api/customers`, { headers: { cookie } });
ok(
  response.status !== 401 && response.status !== 403,
  'with the cookie, requests pass through to the console',
);
response = await fetch(`${base}/api/onboard`, {
  method: 'POST',
  headers: { cookie, 'content-type': 'application/json' },
  body: '{}',
});
ok(response.status === 403, 'changes without a same-site Origin are refused');
// the session lasts 30 minutes from the last request
ok(/Max-Age=1800\b/.test(r0cookie()), 'the sign-in cookie lasts 30 minutes');
function r0cookie() {
  return loginSetCookie;
}
const sessionFor = (email, exp) =>
  `mc_session=${exp}.${Buffer.from(email).toString('base64url')}.${createHmac(
    'sha256',
    vars.SESSION_SECRET,
  )
    .update(`session:${exp}:${email}:${hash.slice(-16)}`)
    .digest('hex')}`;
response = await fetch(`${base}/api/customers`, {
  headers: { cookie: sessionFor('boss@example.com', Date.now() + 5 * 60000) },
});
ok(
  response.status !== 401 && /mc_session=\d+\./.test(response.headers.get('set-cookie') || ''),
  'a request renews the 30 minutes',
);
const renewedExp = Number(/mc_session=(\d+)\./.exec(response.headers.get('set-cookie') || '')?.[1]);
ok(renewedExp - Date.now() > 29 * 60000, 'the renewed cookie is good for 30 minutes again');
response = await fetch(`${base}/api/customers`, {
  headers: { cookie: sessionFor('boss@example.com', Date.now() + 29.5 * 60000) },
});
ok(
  response.status !== 401 && !response.headers.get('set-cookie'),
  'a cookie that was just renewed is not renewed on every request',
);
response = await fetch(`${base}/api/customers`, {
  headers: { cookie: sessionFor('boss@example.com', Date.now() - 1000) },
});
ok(response.status === 401, 'after 30 minutes without a request the session has ended');
response = await fetch(`${base}/api/customers`, {
  headers: { cookie: `mc_session=9999999999999.${'0'.repeat(64)}` },
});
ok(response.status === 401, 'an old-style or forged cookie is refused');
response = await fetch(`${base}/api/customers`, {
  headers: { cookie: `mc_session=9999999999999.Ym9zc0BleGFtcGxlLmNvbQ.${'0'.repeat(64)}` },
});
ok(response.status === 401, 'a forged cookie is refused');
response = await post('/_auth/logout', {}, { cookie });
ok((response.headers.get('set-cookie') || '').includes('Max-Age=0'), 'sign out clears the cookie');
// a partner signs in with their own email and password; the code goes to THEIR email
response = await post('/_auth/login', { email: 'partner@example.com', password: PASSWORD });
ok(response.status === 401, "a partner cannot use the owner's password");
response = await post('/_auth/login', { email: 'boss@example.com', password: PARTNER_PW });
ok(response.status === 401, "the owner's email does not work with a partner's password");
lastMail = null;
response = await post('/_auth/login', { email: 'Partner@Example.com', password: PARTNER_PW });
data = await response.json();
const pcode = (lastMail?.text || '').match(/is (\d{6})/)?.[1];
ok(
  response.status === 200 && lastMail?.to[0] === 'partner@example.com' && !!pcode,
  "a partner's code is emailed to the partner, not the owner",
);
response = await post('/_auth/verify', { token: data.token, code: pcode });
const pcookie = (response.headers.get('set-cookie') || '').split(';')[0];
ok(response.status === 200 && pcookie.startsWith('mc_session='), 'the partner signs in');
response = await fetch(`${base}/api/customers`, { headers: { cookie: pcookie } });
ok(response.status !== 401 && response.status !== 403, 'the partner reaches the console');
const swapped = pcookie.replace(
  /^(mc_session=\d+)\.[^.]+\./,
  `$1.${Buffer.from('boss@example.com').toString('base64url')}.`,
);
response = await fetch(`${base}/api/customers`, { headers: { cookie: swapped } });
ok(response.status === 401, "a partner cannot turn their cookie into the owner's");
// a new person (or one whose password was reset) must choose their own password before anything opens
const signIn = async (email, password) => {
  lastMail = null;
  const payload = await (await post('/_auth/login', { email, password })).json();
  const item = (lastMail?.text || '').match(/is (\d{6})/)?.[1];
  const currentPost = await post('/_auth/verify', { token: payload.token, code: item });
  return (currentPost.headers.get('set-cookie') || '').split(';')[0];
};
const ncookie = await signIn('newbie@example.com', PARTNER_PW);
response = await fetch(`${base}/api/customers`, { headers: { cookie: ncookie } });
data = await response.json();
ok(
  response.status === 403 && data.code === 'password_change_required',
  'a new person cannot use the console before choosing a password',
);
response = await fetch(`${base}/`, { headers: { cookie: ncookie } });
text = await response.text();
ok(
  text.includes('Choose your password') && !text.includes('6-digit code'),
  'they are shown the choose-a-password page',
);
const change = (cookieValue, current, next) =>
  post('/_auth/change-password', { current, next }, { cookie: cookieValue });
response = await change(ncookie, 'not the password', 'a brand new password 1');
ok(response.status === 401, 'the current password must be right');
response = await change(ncookie, PARTNER_PW, 'short');
ok(response.status === 400, 'a short new password is refused');
response = await change(ncookie, PARTNER_PW, PARTNER_PW);
ok(response.status === 400, 'the same password again is refused');
response = await change('', PARTNER_PW, 'a brand new password 1');
ok(response.status === 401, 'changing a password needs a signed-in session');
response = await change(pcookie, 'partner password 123', 'x'.repeat(12));
ok(response.status === 200, 'anyone can change their own password later');
response = await fetch(`${base}/api/customers`, { headers: { cookie: pcookie } });
ok(response.status === 401, 'the old session of someone who changed their password is signed out');
response = await change(ncookie, PARTNER_PW, 'a brand new password 1');
ok(response.status === 200, 'the new person chooses a password');
const ncookie2 = (response.headers.get('set-cookie') || '').split(';')[0];
response = await fetch(`${base}/api/customers`, { headers: { cookie: ncookie2 } });
ok(
  response.status !== 401 && response.status !== 403,
  'and the console opens with the new session',
);
response = await post('/_auth/login', { email: 'newbie@example.com', password: PARTNER_PW });
ok(response.status === 401, 'the temporary password no longer works');
response = await post('/_auth/login', {
  email: 'newbie@example.com',
  password: 'a brand new password 1',
});
ok(response.status === 200, 'the new password signs in');
response = await post(
  '/_auth/change-password',
  { current: PASSWORD, next: 'owner tries this 12345' },
  { cookie },
);
ok(response.status === 401 || response.status === 400, 'the owner password is not changed here');
// lock after repeated wrong guesses
let last = 0;
for (let index = 0; index < 8; index++)
  last = (await post('/_auth/login', { email: 'boss@example.com', password: 'wrong-wrong-wrong' }))
    .status;
ok(last === 429, 'too many wrong guesses locks sign-in for a while');
response = await post('/_auth/login', { email: 'boss@example.com', password: PASSWORD });
ok(response.status === 429, 'even the right password waits while locked');
stopAll();

// ---- the console in online mode ------------------------------------------------------------------------------------------------
const records = new Map(); // what the fake database service holds
let loads = 0;
const opsSeen = [];
const st = createServer((req, res) => {
  const chunks = [];
  req.on('data', (event) => chunks.push(event));
  req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.method === 'GET' && req.url === '/team')
      return res.end(JSON.stringify({ owner: 'boss@example.com', team: [] }));
    if (req.method === 'GET' && req.url === '/load') {
      loads++;
      return res.end(JSON.stringify({ records: [...records.values()] }));
    }
    if (req.method === 'POST' && req.url === '/ops') {
      for (const item of JSON.parse(Buffer.concat(chunks).toString())) {
        opsSeen.push(item);
        if (item.t === 'put')
          records.set(`${item.kind}/${item.key}`, {
            kind: item.kind,
            key: item.key,
            data: item.data,
          });
        if (item.t === 'del') records.delete(`${item.kind}/${item.key}`);
      }
      return res.end('{"ok":true}');
    }
    res.statusCode = 404;
    res.end('{}');
  });
});
await new Promise((r2) => st.listen(0, '127.0.0.1', r2));
const CP = 4795;
const KEY = 'k'.repeat(40);
const cons = spawn('node', ['scripts/cloud-boot.mjs', `--port=${CP}`], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: {
    ...process.env,
    GATE_SECRET: KEY,
    MOONLOOM_STEPUP: 'off', // this test is about practice stores, not the emailed code
    DB_URL: `http://127.0.0.1:${st.address().port}`,
    CONSOLE_DB_FILE: join(dir, 'unused.db'),
  },
});
procs.push(cons);
cons.stdout.on('data', () => {});
cons.stderr.on('data', () => {});
for (let index = 0; index < 30; index++) {
  try {
    await fetch(`http://127.0.0.1:${CP}/`);
    break;
  } catch {
    await wait(500);
  }
}
ok(loads === 1, 'the online console loads its records from the database when it starts');
response = await fetch(`http://127.0.0.1:${CP}/api/meta`);
ok(response.status === 401, 'online console refuses requests without the gate secret');
response = await fetch(`http://127.0.0.1:${CP}/api/meta`, {
  headers: { 'x-console-key': 'x'.repeat(40) },
});
ok(response.status === 401, 'online console refuses a wrong gate secret');
response = await fetch(`http://127.0.0.1:${CP}/api/meta`, {
  headers: { 'x-console-key': KEY, host: 'my-console.workers.dev' },
});
data = await response.json();
ok(
  response.status === 200 && data.cloud === true,
  'online console accepts the gate secret and says it is online',
);
response = await fetch(`http://127.0.0.1:${CP}/api/setup/connect`, {
  method: 'POST',
  headers: { 'x-console-key': KEY, 'content-type': 'application/json' },
  body: '{}',
});
data = await response.json();
if (data.job) {
  await wait(500);
  const payload = await (
    await fetch(`http://127.0.0.1:${CP}/api/jobs/${data.job}`, {
      headers: { 'x-console-key': KEY },
    })
  ).json();
  ok(
    payload.status === 'failed' && /access token/i.test(payload.error),
    '"Connect Cloudflare" explains the token is already used online',
  );
} else ok(false, 'connect job started');
response = await fetch(`http://127.0.0.1:${CP}/api/onboard`, {
  method: 'POST',
  headers: { 'x-console-key': KEY, 'content-type': 'application/json' },
  body: JSON.stringify({
    name: 'Practice Shop',
    adminEmail: 'a@b.co',
    months: 6,
    live: false,
    maxProducts: 10,
    maxCategories: 5,
    maxPromotions: 2,
  }),
});
data = await response.json();
ok(
  response.status === 400 && /practice/i.test(data.error || ''),
  'online console refuses practice stores',
);
response = await fetch(`http://127.0.0.1:${CP}/api/settings`, {
  method: 'PUT',
  headers: { 'x-console-key': KEY, 'content-type': 'application/json' },
  body: JSON.stringify({ support_name: 'Cloud Test' }),
});
cons.kill('SIGTERM');
await wait(1500);
ok(
  opsSeen.some(
    (item) => item.t === 'put' && item.kind === 'setting' && /Cloud Test/.test(item.data),
  ),
  'a changed setting is saved to the console database',
);
// one practice store at a time (local mode)
{
  const { onboard } = await import('../../scripts/lib/ops/index.mjs');
  const { saveCustomer } = await import('../../scripts/lib/customers.mjs');
  delete process.env.MOONLOOM_CLOUD;
  saveCustomer({
    name: 'First Practice',
    slug: 'first-practice',
    adminEmail: 'a@b.co',
    driver: 'd1',
    remote: false,
  });
  let msg = '';
  try {
    await onboard({
      name: 'Second Practice',
      adminEmail: 'a@b.co',
      months: 6,
      live: false,
      maxProducts: 10,
      maxCategories: 5,
      maxPromotions: 2,
    });
  } catch (error) {
    msg = error.message;
  }
  ok(
    /Only one practice store/.test(msg) && msg.includes('First Practice'),
    'a second practice store is refused while one exists',
  );
}
rmSync(cfg, { force: true });
rmSync(dir, { recursive: true, force: true });
console.log(`\n${pass} passed, ${failN} failed`);
mail.close();
st.close();
process.exit(failN ? 1 : 0);
