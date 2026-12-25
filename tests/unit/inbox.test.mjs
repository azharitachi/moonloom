// Messages (api/shared/services/inbox): switch, shopper and staff sides, unread counts, closing, and deleting old conversations.
// Runs on an in-memory SQLite with the real tables from migration 0011.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as inbox from '../../api/shared/services/inbox/index.js';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec('CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT, email TEXT)');
for (const file of ['0011_inbox.sql', '0012_inbox_auto_reply.sql'])
  sqlite.exec(readFileSync(new URL(`../../db/migrations/${file}`, import.meta.url), 'utf8'));
sqlite.exec(
  "INSERT INTO users VALUES ('u1','Sara Khan','sara@example.com'),('u2','Omar','omar@example.com')",
);
const db = {
  run: async (query, item = []) => ({
    changes: Number(sqlite.prepare(query).run(...item).changes),
  }),
  first: async (query, item = []) => sqlite.prepare(query).get(...item) || null,
  all: async (query, item = []) => sqlite.prepare(query).all(...item),
};
const sara = { id: 'u1', name: 'Sara Khan' };
const omar = { id: 'u2', name: 'Omar' };
const staff = { name: 'Ayesha (store)' };
const rejects = async (promise, part) =>
  assert.rejects(promise, (problem) => new RegExp(part, 'i').test(problem.message));
let count = 0;
const callback = async (name, fn) => {
  await fn();
  count += 1;
  console.log(`  ok  ${name}`);
};

const setSwitch = (enabled, days = 30) =>
  sqlite
    .prepare(
      'INSERT OR REPLACE INTO store_inbox (id, enabled, retention_days, updated_at) VALUES (1,?,?,?)',
    )
    .run(enabled, days, new Date().toISOString());

await callback('off: every call is refused', async () => {
  await rejects(inbox.requireInbox(db), 'not turned on');
});
setSwitch(1, 30);

let id;
await callback('shopper starts a conversation; staff see it unread', async () => {
  const thread = await inbox.createMine(db, sara, {
    subject: 'Where is my order?',
    body: 'Placed it on Monday.',
  });
  id = thread.id;
  assert.equal(thread.status, 'open');
  assert.equal(await inbox.unreadStaff(db), 1);
  assert.equal(await inbox.unreadMine(db, sara), 0);
  const list = await inbox.listStaff(db, {});
  assert.equal(list.items[0].customer.email, 'sara@example.com');
});

await callback(
  'the first message gets an automatic reply asking for details, after the question',
  async () => {
    const thread = await inbox.getStaff(db, id);
    assert.deepEqual(
      thread.messages.map((message) => message.name),
      ['Sara Khan', inbox.AUTO_NAME],
    );
    assert.match(thread.messages[1].body, /order number/);
    assert.match(thread.messages[1].body, /product/);
    assert.equal(thread.lastFrom, 'customer'); // staff still see it as waiting for an answer
    assert.equal((await inbox.listStaff(db, {})).items[0].preview, 'Placed it on Monday.');
  },
);

await callback("the store's own automatic wording replaces the built-in text", async () => {
  const custom = { order: 'Hi! About {order}: what do you need?', product: '', other: '' };
  assert.equal(inbox.autoText('order', 'MM-9', custom), 'Hi! About order MM-9: what do you need?');
  assert.equal(inbox.autoText('order', '', custom), 'Hi! About your order: what do you need?');
  assert.match(inbox.autoText('product', '', custom), /product name/); // empty = built-in
  sqlite.prepare("UPDATE store_inbox SET auto_other = 'Tell us more.'").run();
  const other = await inbox.createMine(
    db,
    { id: 'u2', name: 'Omar' },
    { topic: 'other', subject: 'Hello', body: 'Hi' },
  );
  assert.equal(other.messages[1].body, 'Tell us more.');
  sqlite.prepare("UPDATE store_inbox SET auto_other = ''").run();
  sqlite.prepare('DELETE FROM inbox_messages WHERE thread_id = ?').run(other.id);
  sqlite.prepare('DELETE FROM inbox_threads WHERE id = ?').run(other.id);
});

await callback('staff reply: shopper sees it unread, opening clears it', async () => {
  await inbox.replyStaff(db, staff, id, { body: 'It ships today.' });
  assert.equal(await inbox.unreadStaff(db), 0);
  assert.equal(await inbox.unreadMine(db, sara), 1);
  const thread = await inbox.getMine(db, sara, id);
  assert.equal(thread.messages.length, 3); // question, automatic reply, staff answer
  assert.equal(thread.messages[2].from, 'staff');
  assert.equal(await inbox.unreadMine(db, sara), 0);
});

await callback("another shopper cannot read or answer someone else's conversation", async () => {
  await rejects(inbox.getMine(db, omar, id), 'not found');
  await rejects(inbox.replyMine(db, omar, id, { body: 'hi' }), 'not found');
});

await callback('empty and over-long messages are refused', async () => {
  await rejects(inbox.replyMine(db, sara, id, { body: '   ' }), '.');
  await rejects(inbox.replyMine(db, sara, id, { body: 'x'.repeat(inbox.BODY_MAX + 1) }), '.');
});

await callback('search finds by name, email and subject', async () => {
  for (const term of ['sara', 'example.com', 'order'])
    assert.equal((await inbox.listStaff(db, { search: term })).items.length, 1, term);
  assert.equal((await inbox.listStaff(db, { search: 'nobody' })).items.length, 0);
});

await callback('closed conversations are kept for the retention days, then deleted', async () => {
  await inbox.setClosed(db, id, true);
  assert.equal((await inbox.listStaff(db, { status: 'open' })).items.length, 0);
  assert.equal((await inbox.listStaff(db, { status: 'closed' })).items.length, 1);
  assert.equal(await inbox.purgeOld(db, { force: true }), 0);
  sqlite.prepare("UPDATE inbox_threads SET closed_at = '2000-01-01T00:00:00.000Z'").run();
  assert.equal(await inbox.purgeOld(db, { force: true }), 1);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM inbox_messages').get().n, 0);
});

await callback('retention 0 deletes at close', async () => {
  setSwitch(1, 0);
  const thread = await inbox.createMine(db, sara, {
    subject: 'Size question',
    body: 'Is it true to size?',
  });
  const result = await inbox.setClosed(db, thread.id, true);
  assert.equal(result.deleted, true);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM inbox_threads').get().n, 0);
});

await callback('a shopper can have only one open conversation', async () => {
  setSwitch(1, 30);
  const first = await inbox.createMine(db, omar, { subject: 'Question', body: 'Hello' });
  await rejects(
    inbox.createMine(db, omar, { subject: 'One more', body: 'Hello' }),
    'open conversation',
  );
  await inbox.setClosed(db, first.id, true);
  await inbox.createMine(db, omar, { subject: 'One more', body: 'Hello' });
});

await callback('an open conversation nobody writes in for 14 days is closed', async () => {
  sqlite
    .prepare(
      "UPDATE inbox_threads SET last_message_at = '2000-01-01T00:00:00.000Z' WHERE status = 'open'",
    )
    .run();
  await inbox.purgeOld(db, { force: true });
  assert.equal(
    sqlite.prepare("SELECT COUNT(*) n FROM inbox_threads WHERE status = 'open'").get().n,
    0,
  );
});

console.log(`inbox: ${count} checks passed`);
