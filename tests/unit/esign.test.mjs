// Signing by email, rule by rule, in one process: expiry, one use, replaced links, a changed document, and what is stored.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
await new Promise((resolve) => fakeResend.listen(4797, '127.0.0.1', resolve));
const dir = mkdtempSync(join(tmpdir(), 'esign-'));
Object.assign(process.env, {
  CONSOLE_DB_FILE: join(dir, 'console.db'),
  MOONLOOM_OWNER: 'owner@x.com',
  RESEND_API_BASE: 'http://127.0.0.1:4797',
  CONSOLE_PUBLIC_URL: 'https://console.example.com',
});

let count = 0;
const ok = (match) => console.log(`ok ${(count += 1)} ${match}`);
try {
  const { saveSettings } = await import('../../scripts/lib/customers.mjs');
  const td = await import('../../console/server/lib/teamdata.mjs');
  const esign = await import('../../console/server/lib/esign.mjs');
  const tokenOf = (mail) => /\/sign\/([a-f0-9]{64})/.exec(mail.text)[1];
  const day = 24 * 3600 * 1000;

  await td.addManager('p@x.com');
  await assert.rejects(esign.send({ kind: 'agreement', email: 'p@x.com' }), /Email is not set up/);
  ok('nothing is sent until email is set up');
  saveSettings({ bill_business: 'Acme Co', bill_email: 'billing@acme.test', resendKey: 're_test' });

  await assert.rejects(
    esign.send({ kind: 'agreement', email: 'owner@x.com' }),
    /Only sales partners/,
  );
  await assert.rejects(
    esign.send({ kind: 'agreement', email: 'nobody@x.com' }),
    /Only sales partners/,
  );
  ok('only a sales partner can be sent the agreement');

  await esign.send({ kind: 'agreement', email: 'p@x.com', by: 'owner@x.com' });
  const [mail] = sent;
  const first = tokenOf(mail);
  assert.match(mail.text, /^Please review and sign:/);
  assert.match(mail.text, /https:\/\/console\.example\.com\/sign\/[a-f0-9]{64}/);
  assert.ok(
    mail.text.includes('Confidential information'),
    'the email carries the whole agreement',
  );
  assert.equal(mail.to, 'p@x.com');
  ok('the email has the whole agreement and a link on the Console address');

  const doc = await esign.open(first);
  assert.equal(doc.email, 'p@x.com');
  assert.equal(td.hasAccepted('p@x.com'), false);
  ok('opening the link signs nothing');

  const day8 = new Date(Date.now() + 8 * day);
  await assert.rejects(esign.open(first, day8), /expired/);
  await assert.rejects(esign.complete(first, { name: 'Pat Partner' }, day8), /expired/);
  assert.equal(td.hasAccepted('p@x.com'), false);
  ok('after 7 days the link no longer opens or signs');

  await assert.rejects(
    esign.send({ kind: 'agreement', email: 'p@x.com' }),
    /can be sent again after/,
  );
  const in5h = new Date(Date.now() + 5 * 3600 * 1000);
  await assert.rejects(
    esign.send({ kind: 'agreement', email: 'p@x.com', now: in5h }),
    /already emailed/,
  );
  assert.equal(sent.length, 1, 'nothing was sent while the 6 hours had not passed');
  ok('the same person cannot be emailed the same document again for 6 hours');

  // two clicks at the same moment: only one email goes out
  await td.addManager('q@x.com');
  const before = sent.length;
  const twice = await Promise.allSettled([
    esign.send({ kind: 'agreement', email: 'q@x.com' }),
    esign.send({ kind: 'agreement', email: 'q@x.com' }),
  ]);
  assert.equal(twice.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(sent.length, before + 1);
  ok('a double click sends one email, not two');

  const in7h = new Date(Date.now() + 7 * 3600 * 1000);
  await esign.send({ kind: 'agreement', email: 'p@x.com', now: in7h });
  await assert.rejects(esign.open(first), /newer link/);
  const second = tokenOf(sent.at(-1));
  ok('a newer email replaces the older link');

  await assert.rejects(esign.complete(second, { name: 'P' }), /full name/);
  assert.equal(td.hasAccepted('p@x.com'), false);
  ok('a signature needs a typed full name');

  td.saveAgreement({
    title: 'New rules',
    text: 'These are the new rules for sales partners. '.repeat(10),
  });
  await assert.rejects(esign.open(second), /changed after/);
  await assert.rejects(esign.complete(second, { name: 'Pat Partner' }), /changed after/);
  ok('a link for an older text cannot sign the new text');

  await esign.send({
    kind: 'agreement',
    email: 'p@x.com',
    now: new Date(Date.now() + 14 * 3600 * 1000),
  });
  const third = tokenOf(sent.at(-1));
  const beforeSigning = sent.length;
  const rawDb = await import('../../scripts/lib/db.mjs');
  const hashBefore = rawDb.get('team', 'p@x.com').hash;
  const done = await esign.complete(third, {
    name: 'Pat Partner',
    ip: '203.0.113.9',
    agent: 'TestBrowser',
  });
  assert.equal(td.hasAccepted('p@x.com'), true);
  const consent = td
    .consents()
    .find((item) => item.email === 'p@x.com' && item.decision === 'accepted');
  assert.deepEqual(
    [consent.name, consent.via, consent.ip, consent.agent],
    ['Pat Partner', 'email', '203.0.113.9', 'TestBrowser'],
  );
  assert.equal(done.record.status, 'signed');
  assert.deepEqual(
    sent
      .slice(beforeSigning)
      .map((item) => item.to)
      .sort(),
    ['billing@acme.test', 'p@x.com', 'p@x.com'],
  );
  ok('signing records name, address, browser and "by email"; the signed copy goes to both');

  // the partner's sign-in details arrive when they sign, and the password in the email is the one that works
  const loginMail = sent.slice(beforeSigning).find((item) => /sign-in/i.test(item.subject));
  const password = /Password:\s+(\S+)/.exec(loginMail.text)?.[1] || '';
  assert.equal(loginMail.to, 'p@x.com');
  assert.match(loginMail.text, /Address:\s+https:\/\/console\.example\.com/);
  assert.match(loginMail.text, /Email:\s+p@x\.com/);
  const stored = rawDb.get('team', 'p@x.com').hash;
  const [, iter, salt, digest] = stored.split('$');
  const { pbkdf2Sync } = await import('node:crypto');
  assert.notEqual(stored, hashBefore);
  assert.equal(
    pbkdf2Sync(password, Buffer.from(salt, 'hex'), Number(iter), 32, 'sha256').toString('hex'),
    digest,
  );
  assert.ok(done.record.loginEmailedAt && !done.record.loginProblem);
  assert.doesNotMatch(loginMail.text, /owner/i);
  ok('signing the agreement emails the partner their sign-in details, and that password works');

  // an email that fails must not change anyone's password (nobody would know the new one)
  await td.addManager('lf@x.com');
  const hashQ = rawDb.get('team', 'lf@x.com').hash;
  await assert.rejects(
    td.issueLogin('lf@x.com', async () => {
      throw new Error('mail down');
    }),
    /mail down/,
  );
  assert.equal(rawDb.get('team', 'lf@x.com').hash, hashQ);
  ok('a login email that fails leaves the password as it was');

  await assert.rejects(esign.complete(third, { name: 'Pat Partner' }), /already signed/);
  ok('a link cannot be used twice');

  console.log(`${count} checks passed`);
} finally {
  fakeResend.close();
  rmSync(dir, { recursive: true, force: true });
}
