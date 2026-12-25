// A customer's own domain: what is asked of Cloudflare, what the customer is told, and that mistakes are stopped early.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'owndomain-'));
const calls = [];
const mails = [];
let hostnameState = { status: 'pending', ssl: { status: 'pending_validation' } };
const json = (res, result) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ success: true, result }));
};
const fake = http.createServer((req, res) => {
  let text = '';
  req.on('data', (part) => (text += part));
  req.on('end', () => {
    calls.push(`${req.method} ${req.url} ${text}`);
    const url = req.url;
    if (url.startsWith('/zones?name='))
      return json(res, [{ id: 'Z1', status: 'active', account: { id: 'A1' } }]);
    if (url.includes('/challenges/widgets')) return json(res, []);
    if (url.includes('/dns_records') && req.method === 'GET') return json(res, []);
    if (url.includes('/fallback_origin') && req.method === 'GET') return json(res, {});
    if (url.endsWith('/custom_hostnames') && req.method === 'POST')
      return json(res, { id: 'H1', status: 'pending', ssl: { status: 'initializing' } });
    if (url.includes('/custom_hostnames/H1') && req.method === 'GET')
      return json(res, { ...hostnameState, verification_errors: [] });
    if (url.includes('/workers/routes') && req.method === 'GET') return json(res, []);
    if (url.includes('/workers/routes') && req.method === 'POST') return json(res, { id: 'R1' });
    if (req.url === '/emails') {
      mails.push(JSON.parse(text));
      return json(res, { id: 'm1' });
    }
    return json(res, {});
  });
});
await new Promise((resolve) => fake.listen(4796, resolve));
Object.assign(process.env, {
  CONSOLE_DB_FILE: join(dir, 'console.db'),
  CF_API_BASE: 'http://127.0.0.1:4796',
  RESEND_API_BASE: 'http://127.0.0.1:4796',
  MOONLOOM_CLOUD: '',
});
const db = await import('../../scripts/lib/db.mjs');
const { saveSettings, findCustomer } = await import('../../scripts/lib/customers.mjs');
const own = await import('../../scripts/lib/ops/ownDomain.mjs');
const ok = (text) => console.log(`  ✓ ${text}`);
const refused = async (fn, match) => assert.rejects(fn, (error) => match.test(error.message));

saveSettings({
  domain: 'shops-r-us.com',
  cfToken: 'tok',
  resendKey: 're_x',
  bill_business: 'Moonloom',
  bill_email: 'hello@shops-r-us.com',
});
const put = (slug, extra = {}) =>
  db.put('customer', slug, {
    slug,
    name: slug.toUpperCase(),
    adminEmail: `${slug}@acme.pk`,
    driver: 'd1',
    remote: true,
    url: `https://${slug}-store.example.dev`,
    ...extra,
  });
put('acme');
put('other');
put('practice', { remote: false, driver: 'local' });

await refused(
  async () => own.requestOwnDomain(await findCustomer('practice'), 'shop.acme.pk'),
  /practice store/,
);
await refused(
  async () => own.requestOwnDomain(await findCustomer('acme'), 'not a domain'),
  /does not look right/,
);
await refused(
  async () => own.requestOwnDomain(await findCustomer('acme'), 'x.shops-r-us.com'),
  /under your own domain/,
);
ok(
  'a practice store, a bad name and a name under the operator’s own domain are refused before Cloudflare is asked',
);

const out = await own.requestOwnDomain(
  await findCustomer('acme'),
  'https://Shop.Acme.PK/',
  () => {},
);
assert.equal(out.host, 'shop.acme.pk');
const all = calls.join('\n');
assert.match(
  all,
  /POST \/zones\/Z1\/dns_records .*"name":"shops\.shops-r-us\.com".*"proxied":true/,
);
assert.match(all, /PUT \/zones\/Z1\/custom_hostnames\/fallback_origin .*shops\.shops-r-us\.com/);
assert.match(
  all,
  /POST \/zones\/Z1\/custom_hostnames .*"hostname":"shop\.acme\.pk".*"method":"http"/,
);
assert.match(
  all,
  /POST \/zones\/Z1\/workers\/routes .*"pattern":"shop\.acme\.pk\/\*".*"script":"acme-store"/,
);
ok(
  'Cloudflare is asked for the shared target, the custom name with a certificate, and a route to the store’s own Worker',
);

await refused(
  async () => own.requestOwnDomain(await findCustomer('other'), 'shop.acme.pk'),
  /already used by ACME/,
);
ok('the same domain cannot be given to two stores');

const rec = await findCustomer('acme');
assert.equal(rec.ownDomain.status, 'pending');
const help = own.instructions(rec);
assert.equal(help.target, 'shops.shops-r-us.com');
assert.match(help.steps[1], /CNAME\. Name: shop\. Value \(target\): shops\.shops-r-us\.com/);
assert.equal(help.rootNote, '');
ok('the customer is told the exact record: type CNAME, name shop, target shops.shops-r-us.com');

db.put('customer', 'acme', { ...rec, ownDomain: { ...rec.ownDomain, host: 'acme.pk' } });
assert.match(own.instructions(await findCustomer('acme')).rootNote, /www\.acme\.pk/);
assert.match(
  own.instructions({ ownDomain: { host: 'acme.com.pk' } }).rootNote,
  /www\.acme\.com\.pk/,
);
db.put('customer', 'acme', rec);
assert.match(
  own.instructions({ ownDomain: { host: 'shop.acme.com.pk' } }).steps[1],
  /Name: shop\./,
);
ok('a main domain without a prefix gets a warning and the www suggestion (also for .com.pk)');

let seen = await own.readOwnDomain(await findCustomer('acme'));
assert.equal(seen.working, false);
assert.equal(seen.justLive, false);
assert.equal((await findCustomer('acme')).ownDomain.status, 'pending');
assert.equal((await findCustomer('acme')).ownDomain.cloudflare.certificate, 'pending_validation');
assert.ok((await findCustomer('acme')).ownDomain.checkedAt > 0);
ok('while the record is missing the store stays pending and the check is remembered');

hostnameState = { status: 'active', ssl: { status: 'active' } };
seen = await own.readOwnDomain(await findCustomer('acme'));
assert.equal(seen.working, true);
assert.equal(seen.justLive, true);
ok('once Cloudflare reports the name and certificate active, the store is ready to be switched');

assert.equal(own.waiting().length, 1);
db.put('customer', 'acme', {
  ...rec,
  ownDomain: { ...rec.ownDomain, requestedAt: Date.now() - own.GIVE_UP_AFTER - 1 },
});
assert.equal(own.waiting().length, 0);
db.put('customer', 'acme', rec);
ok('the background check stops asking after a week');

await own.emailSteps(await findCustomer('acme'));
assert.equal(mails.length, 1);
assert.deepEqual(mails[0].to, 'acme@acme.pk');
assert.match(mails[0].text, /CNAME/);
assert.match(mails[0].subject, /shop\.acme\.pk/);
ok('the steps can be emailed to the store owner');

fake.close();
rmSync(dir, { recursive: true, force: true });
console.log('own domain: all checks passed');
process.exit(0);
