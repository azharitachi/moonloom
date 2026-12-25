// Checks the JazzCash form we send and how we read the signed answer (no network).
// The hash recipe comes from JazzCash's published integration pattern, not from their official guide: see api/shared/services/jazzcash/client.js.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import * as jc from '../../api/shared/services/jazzcash/client.js';

let count = 0;
const ok = (name) => console.log(`ok ${(count += 1)} ${name}`);
const cfg = {
  mode: 'test',
  creds: { merchant_id: 'MC1', password: 'pw', integrity_salt: 'SALT' },
  settings: {},
};

{
  const object = { pp_B: '2', pp_A: '1', pp_Empty: '', pp_SecureHash: 'x', other: 'no' };
  assert.equal(jc.hashBase('S', object), 'S&1&2');
  const want = createHmac('sha256', 'S').update('S&1&2').digest('hex').toUpperCase();
  assert.equal(await jc.sign('S', object), want);
  ok('the hash covers the salt and the sorted non-empty pp_ values, and is uppercase HMAC-SHA256');
}
{
  const now = new Date('2026-11-27T10:00:00Z');
  const checkoutFields = await jc.checkoutFields(
    cfg,
    { ref: 'T1', amount: 2500, number: 'ML-1234' },
    { returnUrl: 'https://shop.pk/api/payments/jazzcash/return', now },
  );
  assert.equal(checkoutFields.pp_Amount, '250000');
  assert.equal(checkoutFields.pp_TxnCurrency, 'PKR');
  assert.equal(checkoutFields.pp_TxnDateTime, '20261127150000'); // Pakistan time
  assert.equal(checkoutFields.pp_TxnExpiryDateTime, '20261130150000');
  assert.equal(checkoutFields.pp_BillReference, 'ML1234');
  assert.equal(checkoutFields.pp_MerchantID, 'MC1');
  assert.ok(await jc.verify('SALT', checkoutFields), 'our own form verifies');
  ok('the form carries the amount in paisa, Pakistan time, and a valid signature');
  assert.equal(await jc.verify('OTHER', checkoutFields), false);
  assert.equal(await jc.verify('SALT', { ...checkoutFields, pp_Amount: '1' }), false);
  ok('a wrong salt or a changed value fails verification');
}
{
  const answer = async (extra, salt = 'SALT') => {
    const object = {
      pp_TxnRefNo: 'T1',
      pp_Amount: '250000',
      pp_ResponseMessage: 'Thank you',
      ...extra,
    };
    object.pp_SecureHash = await jc.sign(salt, object);
    return object;
  };
  const paid = await jc.readResult(cfg, await answer({ pp_ResponseCode: '000' }));
  assert.deepEqual([paid.valid, paid.state, paid.ref, paid.amount], [true, 'paid', 'T1', '250000']);
  assert.equal(
    (await jc.readResult(cfg, await answer({ pp_ResponseCode: '124' }))).state,
    'pending',
  );
  assert.equal(
    (await jc.readResult(cfg, await answer({ pp_ResponseCode: '999' }))).state,
    'failed',
  );
  const forged = await jc.readResult(cfg, await answer({ pp_ResponseCode: '000' }, 'WRONG'));
  assert.deepEqual([forged.valid, forged.state], [false, 'failed']);
  assert.equal(
    (await jc.readResult(cfg, { pp_ResponseCode: '000', pp_TxnRefNo: 'T1' })).valid,
    false,
  );
  ok(
    '000 is paid, 124 is pending, anything else fails, and an unsigned or wrongly signed "paid" is never accepted',
  );
}
{
  assert.equal(jc.formUrl(cfg), jc.FORMS.test);
  assert.equal(jc.formUrl({ ...cfg, mode: 'live' }), jc.FORMS.live);
  assert.equal(
    jc.formUrl({ ...cfg, settings: { form_url: 'https://x.example/' } }),
    'https://x.example/',
  );
  ok('test, live and an overridden payment page address');
}
console.log(`\n${count} JazzCash checks passed`);
