// Runs the real Console server and checks what a person with a free account can do: make and see only their own store, nothing
// else, and never read which services run the platform.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'member-'));
const PORT = 4797;
const OWNER = 'owner@x.com';
const env = {
  ...process.env,
  CONSOLE_DB_FILE: join(dir, 'console.db'),
  MOONLOOM_ROLES_TEST: '1',
  MOONLOOM_STEPUP: 'off',
  MOONLOOM_OWNER: OWNER,
  MOONLOOM_CLOUD: '',
};
Object.assign(process.env, env);
const db = await import('../../scripts/lib/db.mjs');
const free = await import('../../console/server/lib/freetier.mjs');
const store = (slug, name, createdBy, createdByRole) =>
  db.put('customer', slug, {
    slug,
    name,
    adminEmail: createdBy,
    driver: 'd1',
    preset: 'general',
    url: `https://${slug}-store.example.dev`,
    createdBy,
    createdByRole,
  });
store('mine', 'Mine', 'ana@x.com', 'member');
db.put('customer', 'half', {
  slug: 'half',
  name: 'Half',
  adminEmail: 'dee@x.com',
  driver: 'd1',
  preset: 'general',
  url: '',
  createdBy: 'dee@x.com',
  createdByRole: 'member',
});
store('theirs', 'Theirs', 'bo@x.com', 'member');
store('ownershop', 'Owner Shop', OWNER, 'owner');
const task = (id, title, storeSlug, by) =>
  db.put('activity', id, {
    id,
    title,
    store: storeSlug,
    by,
    status: 'done',
    startedAt: new Date().toISOString(),
    log: ['Deploying the Worker to Cloudflare'],
  });
task('aa11', 'Set up Mine', 'mine', 'ana@x.com');
task('aa12', 'Update on Cloudflare D1 for Mine', 'mine', OWNER);
db.put('activity', 'aa13', {
  id: 'aa13',
  title: 'Set up Lost',
  store: 'mine',
  by: 'ana@x.com',
  status: 'running',
  startedAt: new Date(Date.now() - 1000).toISOString(),
  log: '',
});
db.put('activity', 'aa14', {
  id: 'aa14',
  title: 'Set up Shown',
  store: 'mine',
  by: 'ana@x.com',
  status: 'done',
  startedAt: new Date(Date.now() - 2000).toISOString(),
  finishedAt: new Date().toISOString(),
  log: "Creating the store's database on Cloudflare…\nPublishing to Cloudflare…\nPublished: https://shown-store.me.workers.dev\nLive at https://shown.example.com with human verification on.",
});
task('bb11', 'Set up Theirs', 'theirs', 'bo@x.com');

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
    },
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
  });
  const text = await res.text();
  let data = {};
  try {
    data = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { ...data, status: res.status, raw: text };
};
const ana = as('ana@x.com', 'member');
const cy = as('cy@x.com', 'member'); // no store yet
const owner = as(OWNER, 'owner');
let count = 0;
const ok = (name, cond, extra = '') => {
  assert.ok(cond, `${name} ${extra}`);
  count++;
  console.log('  ok', name);
};

try {
  // ---- the plan
  const body = free.freeStoreBody({ name: 'Zed', slug: 'zed', email: 'cy@x.com' });
  ok(
    'a free store gets the free limits',
    body.maxProducts === 100 &&
      body.maxVariants === 5 &&
      body.maxCategories === 5 &&
      body.maxPromotions === 2,
  );
  ok('and one month, which the person cannot change', body.months === 1);
  ok(
    'a month typed in the request is ignored',
    free.freeStoreBody({ name: 'Zed', slug: 'zed', email: 'cy@x.com', months: 99 }).months === 1,
  );
  ok(
    'and none of the extras',
    !body.branches && !body.pos && !body.warehouses && !body.fbr && !body.couriers && !body.team,
  );
  ok('the login goes to the person who signed up', body.adminEmail === 'cy@x.com');

  // ---- their own page
  const mine = await ana('GET', '/api/member');
  ok(
    'a member sees only their own store',
    mine.stores.length === 1 && mine.stores[0].slug === 'mine',
  );
  ok('and cannot make a second one', mine.canCreate === false);
  ok('a person with no store can make one', (await cy('GET', '/api/member')).canCreate === true);
  ok('the page offers the looks', (await cy('GET', '/api/member')).looks.length > 3);

  // ---- limits on making stores
  const second = await ana('POST', '/api/member/stores', { name: 'Another' });
  ok(
    'a second store is refused',
    second.status === 400 && /1 store/.test(second.error),
    second.error,
  );
  ok('with a way to reach support', /contact support/i.test(second.error));
  ok(
    'a store needs a name',
    (await cy('POST', '/api/member/stores', { name: '  ' })).status === 400,
  );
  ok(
    'a name kept for the service is refused',
    (await cy('POST', '/api/member/stores', { name: 'Admin' })).status === 400,
  );

  // ---- everything else is closed
  for (const [method, path] of [
    ['GET', '/api/customers'],
    ['GET', '/api/customers/mine'],
    ['GET', '/api/audit'],
    ['GET', '/api/team'],
    ['GET', '/api/billing/cloudflare'],
    ['GET', '/api/setup'],
    ['POST', '/api/customers/mine/update'],
    ['POST', '/api/customers/mine/limits'],
  ])
    ok(`${method} ${path} is not for members`, (await ana(method, path)).status === 403);

  // ---- what they read about their store
  const activity = (await ana('GET', '/api/member/activity')).tasks;
  ok(
    'the activity shows their own tasks only',
    activity.length === 4 && activity.every((item) => !/Theirs/.test(item.title)),
  );
  ok(
    'a creation task reads as a plain sentence',
    activity.some((item) => item.title === 'Your store “Mine” was set up'),
  );
  ok(
    'nothing names the services behind the platform',
    !/cloudflare|workers\.dev|\bD1\b|worker/i.test(JSON.stringify(activity)),
    JSON.stringify(activity),
  );
  ok(
    'each task tells what happened in plain steps',
    activity.every((item) => item.steps.length > 0 && typeof item.steps[0] === 'string'),
  );
  ok('nothing is being set up at the start', (await ana('GET', '/api/member')).settingUp === null);
  const lost = activity.find((item) => item.id === 'aa13');
  ok('a set-up nothing is running any more shows as a problem', lost.status === 'problem');
  const shown = activity.find((item) => item.id === 'aa14');
  ok(
    'the steps of a finished set-up are told in plain words',
    shown.steps.includes('Creating your store’s database.') &&
      shown.steps.includes('Your store is published.') &&
      shown.steps.some((line) => line.includes('shown.example.com')) &&
      !/workers\.dev|cloudflare/i.test(shown.steps.join(' ')),
    shown.steps.join(' | '),
  );
  const taken = await as('cy@x.com', 'member')('POST', '/api/member/stores', { name: 'Theirs' });
  ok(
    'a store name that is taken is refused at once, without naming the other store',
    taken.status === 400 && /already taken/.test(taken.error) && !/bo@x\.com/.test(taken.raw),
    taken.raw,
  );
  const dee = as('dee@x.com', 'member');
  ok(
    'a store that is online cannot be removed from here',
    (await ana('POST', '/api/member/stores/mine/remove')).status === 400,
  );
  ok(
    "someone else's store cannot be removed",
    (await dee('POST', '/api/member/stores/theirs/remove')).status === 400,
  );
  const gone = await dee('POST', '/api/member/stores/half/remove');
  ok(
    'an unfinished store can be removed by its owner',
    gone.status === 200 && !!gone.job,
    gone.raw,
  );
  let state = {};
  for (let tries = 0; tries < 40 && state.status !== 'done'; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    state = JSON.parse((await dee('GET', `/api/member/jobs/${gone.job}`)).raw);
  }
  ok('the removal finishes', state.status === 'done', JSON.stringify(state));
  const after = await dee('GET', '/api/member');
  ok('then they can create a store again', after.stores.length === 0 && after.canCreate === true);
  ok('the technical log is never sent', !/Deploying/.test(JSON.stringify(activity)));
  ok(
    "someone else's task cannot be opened",
    (await ana('GET', '/api/member/jobs/bb11')).status === 400,
  );

  // ---- the people who run the service still see these stores
  const all = (await owner('GET', '/api/customers')).customers.map((item) => item.slug).sort();
  ok('the owner sees member stores too', all.join() === 'mine,ownershop,theirs', all.join());

  console.log(`\nmember: ${count} checks passed`);
} catch (error) {
  console.error('\nFAILED:', error.message, '\n', stderr.join('').slice(-1500));
  process.exitCode = 1;
} finally {
  child.kill();
  rmSync(dir, { recursive: true, force: true });
}
