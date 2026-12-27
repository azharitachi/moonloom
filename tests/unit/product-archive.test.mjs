// Deleting a product: one that was ordered (or booked) is archived and keeps its history; one that never was is deleted for good.
// Runs on an in-memory SQLite with every real migration.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as products from '../../api/shared/repos/productRepo.js';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec('PRAGMA foreign_keys = ON');
const dir = new URL('../../db/migrations/', import.meta.url);
for (const file of readdirSync(dir)
  .filter((name) => name.endsWith('.sql'))
  .sort())
  sqlite.exec(readFileSync(new URL(file, dir), 'utf8'));
const db = {
  run: async (query, item = []) => ({
    changes: Number(sqlite.prepare(query).run(...item).changes),
  }),
  first: async (query, item = []) => sqlite.prepare(query).get(...item) || null,
  all: async (query, item = []) => sqlite.prepare(query).all(...item),
  batch: async (statements) => {
    for (const [query, item] of statements) sqlite.prepare(query).run(...item);
  },
};
let count = 0;
const check = async (name, fn) => {
  await fn();
  count += 1;
  console.log(`  ok  ${name}`);
};

sqlite.exec("INSERT INTO categories (id, name, slug) VALUES ('c1', 'Shirts', 'shirts')");
for (const [id, name] of [
  ['ordered', 'Blue shirt'],
  ['never', 'Red shirt'],
])
  sqlite
    .prepare(
      `INSERT INTO products (id, category_id, name, slug, description, price, images, is_active, created_at)
       VALUES (?, 'c1', ?, ?, '', 1500, '[]', 1, '2026-01-01')`,
    )
    .run(id, name, id);
sqlite.exec(`
  INSERT INTO product_variants (id, product_id, size, color, stock) VALUES ('v-ordered', 'ordered', 'L', 'Blue', 5), ('v-never', 'never', 'L', 'Red', 5);
  INSERT INTO orders (id, order_number, customer_name, email, phone, address, city, payment_method, subtotal, shipping, total, status, created_at)
    VALUES ('o1', 'N-1', 'Ayesha', 'a@example.com', '0300', 'Street 1', 'Lahore', 'cod', 3000, 0, 3000, 'pending', '2026-01-02');
  INSERT INTO order_items (id, order_id, product_id, variant_id, name, size, color, price, qty)
    VALUES ('i1', 'o1', 'ordered', 'v-ordered', 'Blue shirt', 'L', 'Blue', 1500, 2);`);

await check('a product that was never ordered is deleted for good', async () => {
  assert.equal(await products.remove(db, 'never'), 'deleted');
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM products WHERE id = 'never'").get().n, 0);
  assert.equal(
    sqlite.prepare("SELECT COUNT(*) AS n FROM product_variants WHERE product_id = 'never'").get().n,
    0,
  );
});

await check('a product with orders is archived: hidden, and everything is kept', async () => {
  assert.equal(await products.remove(db, 'ordered'), 'archived');
  const row = sqlite
    .prepare("SELECT is_active, archived_at FROM products WHERE id = 'ordered'")
    .get();
  assert.equal(row.is_active, 0);
  assert.ok(row.archived_at);
  assert.equal(
    sqlite.prepare("SELECT stock FROM product_variants WHERE id = 'v-ordered'").get().stock,
    5,
  );
  assert.equal(
    sqlite.prepare("SELECT name FROM order_items WHERE id = 'i1'").get().name,
    'Blue shirt',
  );
});

await check('an archived product is out of the normal list and in the Archived view', async () => {
  const all = await products.list(db, {});
  assert.equal(all.items.length, 0);
  const archived = await products.list(db, { quick: 'archived' });
  assert.deepEqual(
    archived.items.map((item) => item.name),
    ['Blue shirt'],
  );
  assert.ok(archived.items[0].archived_at);
  assert.equal(
    (await products.list(db, { quick: 'hidden' })).items.length,
    0,
    'it is not also "hidden"',
  );
});

await check('a product with a booking is archived too', async () => {
  sqlite.exec(`
    INSERT INTO products (id, category_id, name, slug, description, price, images, is_active, created_at) VALUES ('svc', 'c1', 'Haircut', 'haircut', '', 2000, '[]', 1, '2026-01-01');
    INSERT INTO appointments (id, order_id, provider_id, product_id, service_name, provider_name, day, start_time, end_time, duration_minutes, price, status, source, status_at, created_at)
      VALUES ('a1', 'o1', 'x', 'svc', 'Haircut', 'Sana', '2027-01-04', '10:00', '11:00', 60, 2000, 'booked', 'shop', '2026-01-02', '2026-01-02');`);
  assert.equal(await products.remove(db, 'svc'), 'archived');
});

console.log(`product archive: ${count} checks passed`);
