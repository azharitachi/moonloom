// Where each kind of sign-in goes after logging in, including the shared-machine case:
// a warehouse worker logs out (their address is left in ?next=), then a cashier signs in on the same machine.
import assert from 'node:assert/strict';
import {
  afterLogin,
  staffRedirect,
  homeFor,
  areaRoles,
} from '../../web/src/shared/lib/roleHome.js';

let count = 0;
const is = (name, got, want) => {
  assert.equal(got, want, `${name}: got ${got}, wanted ${want}`);
  count++;
  console.log('  ok', name);
};
const callback = (role) => ({ role });

is(
  'a cashier after the warehouse worker left goes to the till, not the login page',
  afterLogin(callback('cashier'), '/warehouse'),
  '/pos',
);
is(
  'a pharmacist after a branch user goes to the pharmacist screen',
  afterLogin(callback('pharmacist'), '/branch'),
  '/pharmacist',
);
is(
  'a warehouse worker returns to their own saved screen',
  afterLogin(callback('warehouse'), '/warehouse'),
  '/warehouse',
);
is(
  'a deeper address of their own area is kept',
  afterLogin(callback('admin'), '/admin/orders?page=2'),
  '/admin/orders?page=2',
);
is(
  "someone else's deeper address is refused",
  afterLogin(callback('cashier'), '/admin/orders'),
  '/pos',
);
is(
  'no saved address: each role goes home',
  ['admin', 'branch', 'warehouse', 'cashier', 'pharmacist', 'customer']
    .map((item) => afterLogin(callback(item), null))
    .join(' '),
  '/admin /branch /warehouse /pos /pharmacist /shopper',
);
is('a shopper goes back to checkout', afterLogin(callback('customer'), '/checkout'), '/checkout');
is('a shopper cannot open a staff screen', afterLogin(callback('customer'), '/pos'), '/shopper');
is('staff are not sent to shopper pages', afterLogin(callback('cashier'), '/checkout'), '/pos');
is(
  'an address on another site is ignored',
  afterLogin(callback('customer'), '//evil.example/x'),
  '/shopper',
);
is('a full URL is ignored', afterLogin(callback('customer'), 'https://evil.example'), '/shopper');
is(
  'login page is never the destination',
  afterLogin(callback('cashier'), '/login?next=/pos'),
  '/pos',
);
is('/adminx is not the admin area', areaRoles('/adminx'), null);
is('/admin/login is not a destination', afterLogin(callback('admin'), '/admin/login'), '/admin');

is(
  'signed out on a staff screen: login that remembers the screen',
  staffRedirect(null, 'pos', '/pos'),
  '/login?next=%2Fpos',
);
is(
  'signed in as another role: sent to their own home, not the login page',
  staffRedirect(callback('cashier'), 'warehouse', '/warehouse'),
  '/pos',
);
is(
  'the right role may stay',
  staffRedirect(callback('warehouse'), 'warehouse', '/warehouse'),
  null,
);
is(
  'a shopper on a staff screen goes to their account',
  staffRedirect(callback('customer'), 'branch', '/branch'),
  '/shopper',
);
is('home of an unknown role', homeFor('x'), '/shopper');
console.log(`\nrouting: ${count} checks passed`);
