// The switches a new store is created with (messages, team, time slots, appointments, WhatsApp) write to the store's tables.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  readInbox,
  writeInbox,
  readTeam,
  writeTeam,
  readSlots,
  writeSlots,
  readAppointments,
  writeAppointments,
} from '../../scripts/lib/subscription-core.mjs';

let count = 0;
const ok = (match) => console.log(`ok ${(count += 1)} ${match}`);

const database = new DatabaseSync(':memory:');
for (const file of ['0011_inbox.sql', '0012_inbox_auto_reply.sql', '0026_appointments.sql']) {
  database.exec(readFileSync(new URL(`../../db/migrations/${file}`, import.meta.url), 'utf8'));
}
database.exec(`CREATE TABLE store_team (id INTEGER PRIMARY KEY, team_enabled INTEGER NOT NULL DEFAULT 0, max_staff INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
CREATE TABLE store_slots (id INTEGER PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, windows TEXT, updated_at TEXT NOT NULL);`);
const db = {
  exec: async (sql) => database.exec(sql),
  rows: async (sql) => database.prepare(sql).all(),
};

// "Messages" on with no automatic replies written yet: empty texts, not NULL (the columns cannot be NULL)
await writeInbox(db, {
  enabled: true,
  retentionDays: 30,
  auto: { order: '', product: '', other: '' },
});
const inbox = await readInbox(db);
assert.equal(inbox.enabled, true);
assert.equal(inbox.retentionDays, 30);
assert.deepEqual(inbox.auto, { order: '', product: '', other: '' });
ok('messages can be switched on with empty automatic replies');
await writeInbox(db, {
  enabled: true,
  retentionDays: 7,
  auto: { order: "Thanks, we'll look", product: '', other: '' },
});
assert.equal((await readInbox(db)).auto.order, "Thanks, we'll look");
ok('an automatic reply with an apostrophe is stored as written');

await writeTeam(db, { enabled: true, max: 3 });
assert.deepEqual(await readTeam(db), { enabled: true, max: 3 });
await writeSlots(db, { enabled: true });
assert.equal((await readSlots(db)).enabled, true);
await writeAppointments(db, { enabled: true });
assert.equal((await readAppointments(db)).enabled, true);
ok('team (with its limit), time slots and appointments are written and read back');

console.log(`${count} checks passed`);
