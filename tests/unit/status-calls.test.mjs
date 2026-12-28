// Looking at a store (the Console overview) must cost a handful of database calls, not one per question: on D1 every call starts wrangler.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as migrations from '../../scripts/lib/migrations.mjs';
import {
  withStatusPrefetched,
  readSubscription,
  readLimits,
  readUsage,
  readTax,
  readRestaurant,
  readAppointments,
  readSlots,
  readWhatsapp,
  readInbox,
  readIntegrations,
  readRequestLimit,
  readMarketingOpen,
} from '../../scripts/lib/subscription-core.mjs';

let count = 0;
const ok = (match) => console.log(`ok ${(count += 1)} ${match}`);

// a stand-in for a D1 database: the same sqlite, and every call counted (like wrangler, several SELECTs in one call fail together)
function store(skip = () => false) {
  const database = new DatabaseSync(':memory:');
  database.exec(
    'CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP);',
  );
  for (const file of migrations.load()) {
    if (skip(file.name)) continue;
    database.exec(file.sql);
    database.exec(`INSERT INTO d1_migrations (name) VALUES ('${file.name}');`);
  }
  const conn = { kind: 'd1', calls: 0 };
  conn.rows = async (sql) => {
    conn.calls += 1;
    return database.prepare(sql).all();
  };
  conn.rowsMany = async (sqls) => {
    conn.calls += 1;
    return sqls.map((sql) => database.prepare(sql).all());
  };
  conn.exec = async (sql) => {
    conn.calls += 1;
    database.exec(sql);
  };
  return conn;
}

async function look(conn) {
  const db = await withStatusPrefetched(conn);
  const out = {
    subscription: await readSubscription(db),
    limits: await readLimits(db),
    usage: await readUsage(db),
    tax: await readTax(db),
    restaurant: await readRestaurant(db),
    appointments: await readAppointments(db),
    slots: await readSlots(db),
    whatsapp: await readWhatsapp(db),
    inbox: await readInbox(db),
    integrations: await readIntegrations(db),
    requests: await readRequestLimit(db),
    marketing: await readMarketingOpen(db),
    schema: await migrations.status({ ...db, exec: async () => {} }),
  };
  return out;
}

const current = store();
const seen = await look(current);
assert.equal(current.calls, 1, `an up-to-date store takes one call, took ${current.calls}`);
assert.ok(seen.schema.applied.length > 0);
assert.equal(seen.schema.pending.length, 0);
assert.equal(seen.whatsapp.balance, 0);
ok('a store that is up to date is read with ONE database call');

// an older store: the last updates were never run (their tables and columns are missing)
const older = store((name) => /appointments|whatsapp|restaurant|tax/.test(name));
const old = await look(older);
assert.ok(older.calls <= 3, `an older store takes at most three calls, took ${older.calls}`);
assert.equal(old.appointments.enabled, false);
assert.equal(old.whatsapp.enabled, false);
assert.ok(old.schema.pending.length > 0);
ok('an older store is read with a few calls, not one per question');

// WhatsApp credits are summed by one question, with the same meaning as before
const credits = store();
await credits.exec(`INSERT INTO store_whatsapp (id, enabled, updated_at) VALUES (1, 1, 'x');
INSERT INTO whatsapp_credits (id, kind, credits, created_at) VALUES ('a', 'topup', 100, '2020-01-01T00:00:00Z'), ('b', 'use', -30, '2999-01-01T00:00:00Z');`);
const wa = (await look(credits)).whatsapp;
assert.equal(wa.enabled, true);
assert.equal(wa.balance, 70);
assert.equal(wa.carried, 100);
ok('WhatsApp balance and carried credits are the same as before');

console.log(`${count} checks passed`);
