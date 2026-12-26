// node tests/unit/phone.test.mjs : Pakistani phone formatting, and that the three copies (server, shop, Console screens) agree.
import assert from 'node:assert/strict';
import { checkPhone, formatPhone } from '../../scripts/lib/phone.mjs';
import { formatPhone as shopFormat } from '../../web/src/shared/lib/phone.js';
import { formatPhone as consoleCopy } from '../../web/src/console/lib/format.js';

let count = 0;
const ok = (name, fn) => {
  fn();
  count++;
  console.log('  ok', name);
};
const consoleFormat = (value, options) => consoleCopy(value, options);

const CASES = [
  ['03001234567', '0300 1234567'],
  ['0300-1234567', '0300 1234567'],
  ['+923001234567', '+92 300 1234567'],
  ['923001234567', '+92 300 1234567'],
  ['00923001234567', '+92 300 1234567'],
  ['3001234567', '0300 1234567'],
  ['042 35123456', '042 35123456'],
  ['04235123456', '042 35123456'],
  ['+92 42 35123456', '+92 42 35123456'],
  ['0', '0'],
  ['03', '03'],
  ['0300 1', '0300 1'],
  ['0300 ', '0300'],
  ['+', '+'],
  ['', ''],
  ['03001234567999', '0300 1234567'],
  ['(0300) 123-4567', '0300 1234567'],
  ['abc', ''],
];
ok('numbers are written the way Pakistanis read them', () => {
  for (const [typed, shown] of CASES) assert.equal(formatPhone(typed), shown, typed);
});
ok('a number typed one digit at a time never gets stuck', () => {
  let shown = '';
  for (const digit of '03001234567') shown = formatPhone(shown + digit);
  assert.equal(shown, '0300 1234567');
  for (let index = 0; index < 11; index += 1) shown = formatPhone(shown.slice(0, -1)); // backspace
  assert.equal(shown, '');
});
ok('a field that always shows the country code (WhatsApp) converts local numbers', () => {
  assert.equal(formatPhone('03001234567', { international: true }), '+92 300 1234567');
  assert.equal(formatPhone('923001234567', { international: true }), '+92 300 1234567');
  assert.equal(formatPhone('', { international: true }), '');
});
ok('the shop and the Console screens give the same answers as the server', () => {
  for (const [typed] of CASES) {
    assert.equal(shopFormat(typed), formatPhone(typed), `shop: ${typed}`);
    assert.equal(consoleFormat(typed), formatPhone(typed), `console: ${typed}`);
    assert.equal(
      shopFormat(typed, { international: true }),
      formatPhone(typed, { international: true }),
    );
  }
});
ok('a complete number passes; a short or foreign one is refused', () => {
  assert.equal(checkPhone('03001234567'), '0300 1234567');
  assert.equal(checkPhone('+92 42 3512 3456'), '+92 42 35123456');
  assert.throws(() => checkPhone('0300 12345'), /Pakistani number/);
  assert.throws(() => checkPhone('12'), /Pakistani number/);
  assert.throws(() => checkPhone(''), /Pakistani number/);
});
console.log(`phone: ${count} checks passed`);
