// "Copy all web pictures into R2": each address is downloaded once per batch, and every row that uses it is switched. No network.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mirror, pending } from '../../api/admin/services/migrate/images.js';

let count = 0;
const ok = (name) => console.log(`ok ${(count += 1)} ${name}`);

const sql = new DatabaseSync(':memory:');
sql.exec(
  'CREATE TABLE products (id INTEGER PRIMARY KEY, images TEXT); CREATE TABLE categories (id INTEGER PRIMARY KEY, image_url TEXT);',
);
const db = {
  all: async (text, args = []) => sql.prepare(text).all(...args),
  first: async (text, args = []) => sql.prepare(text).get(...args),
  run: async (text, args = []) => sql.prepare(text).run(...args),
};
const shared = 'https://img.example.com/shared.jpg';
const insert = sql.prepare('INSERT INTO products (images) VALUES (?)');
for (let index = 0; index < 12; index += 1)
  insert.run(JSON.stringify([shared, `https://img.example.com/p${index}.jpg`]));
insert.run(JSON.stringify(['https://img.example.com/broken.jpg']));
sql.prepare('INSERT INTO categories (image_url) VALUES (?)').run(shared);

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const asked = [];
const fakeFetch = async (address) => {
  asked.push(String(address));
  return String(address).includes('broken')
    ? new Response('no', { status: 404 })
    : new Response(JPEG, { status: 200, headers: { 'content-type': 'image/jpeg' } });
};
const env = { MEDIA: { put: async () => {} } };

let skip = {};
let last;
for (let turn = 0; turn < 10; turn += 1) {
  last = await mirror(db, env, { skip, fetchFn: fakeFetch, all: true });
  skip = last.skip;
  if (!last.remaining) break;
}
assert.equal(last.remaining, 0);
assert.ok(asked.filter((address) => address === shared).length <= 3); // once per batch of 6 rows, not once per row
ok('a picture used in many rows is downloaded once per batch');
assert.equal(await pending(db, env, true), 1);
assert.match(sql.prepare('SELECT image_url FROM categories').get().image_url, /^\/api\/media\//);
const row = JSON.parse(sql.prepare('SELECT images FROM products WHERE id=1').get().images);
assert.ok(row.every((link) => link.startsWith('/api/media/')));
ok('every row and category switched to the copy');
const bad = await mirror(db, env, { fetchFn: fakeFetch, all: true });
assert.deepEqual(
  bad.errors.map((item) => item.url),
  ['https://img.example.com/broken.jpg'],
);
ok('a broken link is reported with where it is');
console.log(`${count} checks`);
