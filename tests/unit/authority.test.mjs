// The authority connectors against a stand-in server over real HTTP: success, wrong credentials, duplicates, the sums,
// credit notes and an unreachable server. Run: node tests/unit/authority.test.mjs
import assert from 'node:assert/strict';
import { ALL } from '../../api/shared/services/authority/registry.js';
import { send, Unreachable } from '../../api/shared/services/authority/client.js';
import { SetupError } from '../../api/shared/services/authority/facts.js';
import { EXPECT, startFake } from '../../scripts/lib/fake-authorities.mjs';

const ADAPTERS = Object.fromEntries(ALL.map((item) => [item.code, item]));
const fake = await startFake();
const env = { AUTHORITY_BASE_URL: fake.base };
const tax = { registrationNo: '1234567', businessName: 'Test Cafe' };

// 2 x Rs 580 (16% inside), minus Rs 100 discount: paid 1060
const line = {
  id: 'l1',
  productId: 'prod1',
  name: 'Latte',
  qty: 2,
  rate: 16,
  saleValue: 1000,
  discount: 86.21,
  tax: 146.21,
  total: 1060,
};
const sale = (usin = 'ORD-1') => ({
  usin,
  dateTime: '2026-01-21 11:15:58',
  buyer: 'Ali',
  payment: 'cash',
  lines: [{ ...line, saleValue: 1000, discount: 100 - 13.79 }],
  saleValue: 1000,
  tax: 146.21,
  discount: 86.21,
  total: 1060,
  qty: 2,
  rate: 16,
});
// make the sums exact: sale 1000 + tax 146.21 - discount 86.21 = 1060
const facts = (usin) => ({ ...sale(usin) });
const creds = (code, extra = {}) => ({
  pos_id: EXPECT[code].pos,
  username: EXPECT[code].username,
  secret: EXPECT[code].secret,
  ...extra,
});
const go = async (code, item, entry = creds(code), mode = 'sandbox') => {
  const adapter = ADAPTERS[code];
  const built = adapter.build(item, { creds: entry, tax, pct_code: '9801.1000' });
  const res = await send({ env, mode, creds: entry }, code, built);
  return { built, v: adapter.verdict(res, item, entry), res };
};

let count = 0;
const callback = async (name, fn) => {
  try {
    await fn();
    count += 1;
    console.log('  ok', name);
  } catch (error) {
    console.error('  FAIL', name, '\n', error);
    process.exitCode = 1;
  }
};

await callback('PRA: invoice accepted, number and QR returned', async () => {
  const { v: value, built } = await go('pra', facts('P-1'));
  assert.equal(value.ok, true, value.message);
  assert.match(value.number, /^4455-\d{8}$/);
  assert.ok(value.qr.includes(`PRAInvNo=${encodeURIComponent(value.number)}`));
  assert.equal(built.body.InvoiceType, 1);
  assert.equal(built.body.Items[0].PCTCode, '98011000');
  assert.equal(fake.log.at(-1).headers.authorization, 'Bearer pra-token-1');
});
await callback('PRA: wrong token is an auth failure, not a retry', async () => {
  const { v: value } = await go('pra', facts('P-2'), creds('pra', { secret: 'nope' }));
  assert.equal(value.ok, false);
  assert.equal(value.auth, true);
});
await callback('PRA: same USIN again is refused', async () => {
  const { v: value } = await go('pra', facts('P-1'));
  assert.equal(value.ok, false);
  assert.match(value.message, /USIN/);
});
await callback('PRA: credit note references the sale', async () => {
  const note = { ...facts('P-1-CN1'), refUsin: 'P-1' };
  const { v: value, built } = await go('pra', note);
  assert.equal(value.ok, true, value.message);
  assert.equal(built.body.InvoiceType, 3);
  assert.equal(built.body.RefUSIN, 'P-1');
});
await callback('PRA: credit note for an unknown sale is refused', async () => {
  const { v: value } = await go('pra', { ...facts('P-9-CN1'), refUsin: 'P-404' });
  assert.equal(value.ok, false);
});
await callback('PRA: a missing PCT code is a setup problem', async () => {
  assert.throws(
    () => ADAPTERS.pra.build(facts('x'), { creds: creds('pra'), tax, pct_code: '' }),
    SetupError,
  );
});
await callback('PRA: sums that do not add up are caught by the authority', async () => {
  const currentFacts = facts('P-3');
  currentFacts.total = 999;
  currentFacts.lines[0].total = 999;
  const { v: value } = await go('pra', currentFacts);
  assert.equal(value.ok, false);
});

await callback('SRB: invoice accepted', async () => {
  const { v: value, built } = await go('srb', facts('S-1'));
  assert.equal(value.ok, true, value.message);
  assert.match(value.number, /^B\d+/);
  assert.ok(value.qr.includes('srb.gos.pk'));
  assert.equal(built.body.netAmount, 1060);
  assert.equal(built.body.pos_user, 'srb-user');
});
await callback('SRB: wrong password is refused', async () => {
  const { v: value } = await go('srb', facts('S-2'), creds('srb', { secret: 'x' }));
  assert.equal(value.ok, false);
});
await callback('SRB: duplicate invoiceId is refused', async () => {
  const { v: value } = await go('srb', facts('S-1'));
  assert.equal(value.ok, false);
});
await callback('SRB: a credit note is not sent (format unconfirmed)', async () => {
  assert.throws(
    () => ADAPTERS.srb.build({ ...facts('S-1-CN1'), refUsin: 'S-1' }, { creds: creds('srb'), tax }),
    SetupError,
  );
});

await callback('KPRA: invoice accepted, QR uses pos_id and invoice_no', async () => {
  const { v: value, built } = await go('kpra', facts('K-1'));
  assert.equal(value.ok, true, value.message);
  assert.ok(value.qr.endsWith('?pos_id=K9001&invoice_no=K-1'));
  assert.equal(built.body.amount, 913.79);
  assert.equal(built.body.total_amount, 1060);
  assert.match(built.body.date_time, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
});
await callback('KPRA: wrong key is an auth failure', async () => {
  const { v: value } = await go('kpra', facts('K-2'), creds('kpra', { secret: 'bad' }));
  assert.equal(value.auth, true);
});
await callback('KPRA: a repeat counts as sent (already recorded)', async () => {
  const { v: value } = await go('kpra', facts('K-1'));
  assert.equal(value.ok, true);
});
await callback('KPRA: credit note goes to its own endpoint', async () => {
  const { v: value, built } = await go('kpra', {
    ...facts('K-1-CN1'),
    refUsin: 'K-1',
    reason: 'Wrong item',
  });
  assert.equal(built.kind, 'credit');
  assert.equal(fake.log.at(-1).kind, 'credit');
  assert.equal(value.ok, true, value.message);
  assert.equal(built.body.invoice_no, 'K-1');
  assert.equal(built.body.credit_note_no, 'K-1-CN1');
});
await callback('KPRA: credit note for an unknown invoice is rejected (404)', async () => {
  const { v: value } = await go('kpra', { ...facts('K-9-CN1'), refUsin: 'K-404', reason: 'x' });
  assert.equal(value.ok, false);
  assert.equal(value.code, '404');
});

await callback('an unreachable server is Unreachable, so the sale is retried later', async () => {
  const down = { AUTHORITY_BASE_URL: 'http://127.0.0.1:9' };
  const currentCreds = creds('pra');
  const built = ADAPTERS.pra.build(facts('P-7'), {
    creds: currentCreds,
    tax,
    pct_code: '98011000',
  });
  await assert.rejects(
    send({ env: down, mode: 'sandbox', creds: currentCreds }, 'pra', built, 2000),
    Unreachable,
  );
});
await callback('real addresses are the published ones', () => {
  assert.equal(
    ADAPTERS.pra.url('sandbox'),
    'https://ims.pral.com.pk/ims/sandbox/api/Live/PostData',
  );
  assert.equal(
    ADAPTERS.pra.url('production'),
    'https://ims.pral.com.pk/ims/production/api/Live/PostData',
  );
  assert.equal(
    ADAPTERS.kpra.url('production', 'invoice'),
    'https://kpra.gov.pk/api/rims-integration',
  );
  assert.equal(
    ADAPTERS.kpra.url('production', 'credit'),
    'https://kpra.gov.pk/api/kpra-credit-note',
  );
  assert.equal(ADAPTERS.srb.url(), 'https://pos.srb.gos.pk/ePOSGateway/v1/SalesInvoiceService.api');
});

await callback('logs never contain a credential', async () => {
  const { redact } = await import('../../api/shared/lib/log.js');
  const currentRedact = redact({
    pos_pass: 'x',
    key: 'k',
    token: 't',
    authorization: 'Bearer z',
    secret_sandbox: 's',
    ok: 'fine',
    nested: { password: 'p' },
  });
  assert.equal(JSON.stringify(currentRedact).match(/"(x|k|t|z|s|p)"/), null);
  assert.equal(currentRedact.ok, 'fine');
});
await callback('PRA / SRB / KPRA POS id formats are checked', () => {
  assert.equal(ADAPTERS.pra.checkPosId('4455'), null);
  assert.ok(ADAPTERS.pra.checkPosId('44 55'));
  assert.equal(ADAPTERS.kpra.checkPosId('K123456'), null);
  assert.ok(ADAPTERS.kpra.checkPosId('K 1;'));
  assert.ok(ADAPTERS.srb.checkPosId('abc'));
});
await fake.close();
console.log(process.exitCode ? 'FAILED' : `${count} passed`);
