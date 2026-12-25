// Inbox: messages between a logged-in shopper and the store's staff. An optional module the service owner switches on.
// A conversation ("thread") belongs to one shopper. Nothing is sent by email: each side sees an unread count in the app.
// A closed conversation is deleted after `retention_days` (0 = as soon as it is closed).
import { newId, nowIso } from '../../lib/ids.js';
import { cached } from '../../lib/memo.js';
import { badRequest, notFound, HttpError } from '../../lib/http.js';
import * as validate from '../../lib/validate.js';

export const BODY_MAX = 2000;
export const SUBJECT_MAX = 120;
const IDLE_DAYS = 14; // an open conversation nobody has written in for this long is closed
const MAX_MESSAGES_PER_HOUR = 20;
const MAX_MESSAGES_PER_THREAD = 300;
const PAGE = 30;

// ---- is it on? --------------------------------------------------------------------------------------------------------------------------
export const getInboxMode = (db) =>
  cached(db, 'inbox-mode', async () => {
    let row = null;
    try {
      row = await db.first('SELECT * FROM store_inbox WHERE id = 1');
    } catch {
      /* table not created yet */
    }
    const days = Number(row?.retention_days);
    return {
      enabled: !!Number(row?.enabled),
      retentionDays: Number.isFinite(days) ? days : 30,
      // the store's own wording for the automatic first reply, per topic ('' = the built-in text)
      auto: {
        order: row?.auto_order || '',
        product: row?.auto_product || '',
        other: row?.auto_other || '',
      },
    };
  });
export async function requireInbox(db) {
  if (!(await getInboxMode(db)).enabled)
    throw notFound('Messages are not turned on for this store.');
}

// ---- deleting old conversations ---------------------------------------------------------------------------------------------------------
// Runs at most once an hour per server; nothing else needs to be scheduled.
let lastPurge = 0;
export async function purgeOld(db, { force = false } = {}) {
  if (!force && Date.now() - lastPurge < 3600000) return 0;
  lastPurge = Date.now();
  const { retentionDays } = await getInboxMode(db);
  const idle = new Date(Date.now() - IDLE_DAYS * 86400000).toISOString();
  await db.run(
    "UPDATE inbox_threads SET status = 'closed', closed_at = ? WHERE status = 'open' AND last_message_at <= ?",
    [nowIso(), idle],
  );
  const before = new Date(Date.now() - retentionDays * 86400000).toISOString();
  const old = await db.all(
    "SELECT id FROM inbox_threads WHERE status = 'closed' AND closed_at IS NOT NULL AND closed_at <= ?",
    [before],
  );
  for (const row of old) {
    await db.run('DELETE FROM inbox_messages WHERE thread_id = ?', [row.id]);
    await db.run('DELETE FROM inbox_threads WHERE id = ?', [row.id]);
  }
  return old.length;
}

const cleanBody = (value) => {
  const text = validate.text(value, 'Message', { max: BODY_MAX });
  if (!text.trim()) throw badRequest('Write a message first');
  return text.trim();
};

const present = (row) => ({
  id: row.id,
  subject: row.subject,
  orderNumber: row.order_number || null,
  status: row.status,
  lastFrom: row.last_from,
  lastMessageAt: row.last_message_at,
  createdAt: row.created_at,
  ...(row.preview !== undefined ? { preview: row.preview } : {}),
  ...(row.customer_name !== undefined
    ? { customer: { id: row.user_id, name: row.customer_name, email: row.customer_email } }
    : {}),
});
const messagesOf = async (db, id) =>
  (
    await db.all(
      'SELECT id, sender, sender_name, body, created_at FROM inbox_messages WHERE thread_id = ? ORDER BY created_at, id',
      [id],
    )
  ).map((row) => ({
    id: row.id,
    from: row.sender,
    name: row.sender_name,
    body: row.body,
    at: row.created_at,
  }));
// Sent once, right after a shopper starts a conversation, so staff get the details they need with the first answer.
export const AUTO_NAME = 'Automatic reply';
const AUTO_END =
  'A member of our team will answer here as soon as they can. This first message was sent automatically.';
// The first answer depends on what the shopper says the message is about.
export const autoText = (topic, orderNumber, custom = {}) => {
  const own = String(custom[topic || 'other'] || '').trim();
  // {order} becomes the order number the shopper gave, or "your order"
  if (own) return own.split('{order}').join(orderNumber ? `order ${orderNumber}` : 'your order');
  return builtIn(topic, orderNumber);
};
const builtIn = (topic, orderNumber) =>
  ({
    order: [
      orderNumber
        ? `Thanks for writing to us about order ${orderNumber}. So we can help you faster, please tell us:`
        : 'Thanks for writing to us about an order. So we can help you faster, please tell us:',
      ...(orderNumber
        ? []
        : ['- Your order number (it is in your confirmation, or under Account > Orders).']),
      '- What you need: where it is, a change to the address or items, a return or exchange, or a payment question.',
      '- If something arrived wrong or damaged: what is wrong, and a photo link if you have one.',
    ],
    product: [
      'Thanks for your question about a product. So we can help you faster, please tell us:',
      '- The product name or the link to its page.',
      '- What you would like to know: sizes, colours, fabric, care, whether it is in stock, or delivery time.',
      '- Your size or the date you need it by, if that matters.',
    ],
    other: [
      'Thanks for writing to us. So we can help you faster, please tell us:',
      '- What you need, in a few words.',
      '- Any order number or product that goes with it.',
    ],
  })[topic || 'other']
    .concat(['', AUTO_END])
    .join('\n');
const TOPICS = ['order', 'product', 'other'];
const previewSql =
  "(SELECT body FROM inbox_messages m WHERE m.thread_id = t.id AND m.sender_name <> 'Automatic reply' ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS preview";

async function addMessage(db, thread, sender, name, body) {
  const count = Number(
    (await db.first('SELECT COUNT(*) AS n FROM inbox_messages WHERE thread_id = ?', [thread.id]))
      ?.n,
  );
  if (count >= MAX_MESSAGES_PER_THREAD)
    throw badRequest('This conversation is full. Start a new one.');
  const at = nowIso();
  await db.run(
    'INSERT INTO inbox_messages (id, thread_id, sender, sender_name, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [newId(), thread.id, sender, name, body, at],
  );
  return at;
}

// The signed-in user in the request only carries the id, so the name shown to staff is read from the account.
const shopperName = async (db, user) =>
  user.name ||
  (await db.first('SELECT name FROM users WHERE id = ?', [user.id]))?.name ||
  'Customer';

// ---- the shopper ------------------------------------------------------------------------------------------------------------------------
export async function listMine(db, user) {
  const rows = await db.all(
    `SELECT t.*, ${previewSql} FROM inbox_threads t WHERE t.user_id = ? ORDER BY t.last_message_at DESC LIMIT 100`,
    [user.id],
  );
  return rows.map((row) => ({ ...present(row), unread: Number(row.customer_unread) > 0 }));
}
export async function unreadMine(db, user) {
  const row = await db.first(
    'SELECT COUNT(*) AS n FROM inbox_threads WHERE user_id = ? AND customer_unread > 0',
    [user.id],
  );
  return Number(row?.n) || 0;
}
async function mineOrFail(db, user, id) {
  const row = await db.first('SELECT * FROM inbox_threads WHERE id = ? AND user_id = ?', [
    id,
    user.id,
  ]);
  if (!row) throw notFound('Conversation not found');
  return row;
}
// Opening a conversation marks it as read.
export async function getMine(db, user, id) {
  const row = await mineOrFail(db, user, id);
  if (Number(row.customer_unread) > 0)
    await db.run('UPDATE inbox_threads SET customer_unread = 0 WHERE id = ?', [id]);
  return { ...present(row), unread: false, messages: await messagesOf(db, id) };
}
async function checkRate(db, user) {
  const since = new Date(Date.now() - 3600000).toISOString();
  const row = await db.first(
    `SELECT COUNT(*) AS n FROM inbox_messages m JOIN inbox_threads t ON t.id = m.thread_id
     WHERE t.user_id = ? AND m.sender = 'customer' AND m.created_at > ?`,
    [user.id, since],
  );
  if (Number(row?.n) >= MAX_MESSAGES_PER_HOUR)
    throw new HttpError(429, 'You have sent many messages. Please wait a little before the next.');
}
export async function createMine(db, user, input = {}) {
  await checkRate(db, user);
  const subject = validate.text(input.subject, 'Subject', { max: SUBJECT_MAX });
  const body = cleanBody(input.body);
  const open = Number(
    (
      await db.first(
        "SELECT COUNT(*) AS n FROM inbox_threads WHERE user_id = ? AND status = 'open'",
        [user.id],
      )
    )?.n,
  );
  if (open >= 1)
    throw badRequest(
      'You already have an open conversation. Please continue it, or wait until the store closes it.',
    );
  let orderNumber = null;
  const wanted = typeof input.orderNumber === 'string' ? input.orderNumber.trim() : '';
  if (wanted) {
    const order = await db.first(
      'SELECT order_number FROM orders WHERE order_number = ? AND user_id = ?',
      [wanted, user.id],
    );
    if (!order) throw badRequest('That order is not on your account');
    orderNumber = order.order_number;
  }
  const topic = TOPICS.includes(input.topic) ? input.topic : orderNumber ? 'order' : 'other';
  const at = nowIso();
  const thread = { id: newId() };
  await db.run(
    `INSERT INTO inbox_threads (id, user_id, subject, order_number, status, last_from, last_message_at, staff_unread, customer_unread, created_at)
     VALUES (?, ?, ?, ?, 'open', 'customer', ?, 1, 0, ?)`,
    [thread.id, user.id, subject, orderNumber, at, at],
  );
  const sent = await addMessage(db, thread, 'customer', await shopperName(db, user), body);
  // an automatic first answer asking what the message is about; it is dated a moment later so it sorts after the question
  await db.run(
    'INSERT INTO inbox_messages (id, thread_id, sender, sender_name, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [
      newId(),
      thread.id,
      'staff',
      AUTO_NAME,
      autoText(topic, orderNumber, (await getInboxMode(db)).auto),
      new Date(Date.parse(sent) + 2).toISOString(),
    ],
  );
  purgeOld(db).catch(() => {});
  return getMine(db, user, thread.id);
}
export async function replyMine(db, user, id, input = {}) {
  await checkRate(db, user);
  const row = await mineOrFail(db, user, id);
  const body = cleanBody(input.body);
  const at = await addMessage(db, row, 'customer', await shopperName(db, user), body);
  // writing in a closed conversation opens it again
  await db.run(
    "UPDATE inbox_threads SET status = 'open', closed_at = NULL, last_from = 'customer', last_message_at = ?, staff_unread = staff_unread + 1 WHERE id = ?",
    [at, id],
  );
  return getMine(db, user, id);
}

// ---- the staff --------------------------------------------------------------------------------------------------------------------------
export async function unreadStaff(db) {
  const row = await db.first(
    "SELECT COUNT(*) AS n FROM inbox_threads WHERE status = 'open' AND staff_unread > 0",
  );
  return Number(row?.n) || 0;
}
// status: 'open' | 'closed' | 'all'. search matches the subject, the shopper's name or email.
export async function listStaff(db, { status = 'open', search = '', page = 1 } = {}) {
  purgeOld(db).catch(() => {});
  const where = [];
  const args = [];
  if (status === 'open' || status === 'closed') {
    where.push('t.status = ?');
    args.push(status);
  }
  const term = String(search || '')
    .trim()
    .toLowerCase()
    .slice(0, 80);
  if (term) {
    where.push('(LOWER(t.subject) LIKE ? OR LOWER(u.name) LIKE ? OR LOWER(u.email) LIKE ?)');
    const like = `%${term}%`;
    args.push(like, like, like);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const offset = (Math.max(1, Number(page) || 1) - 1) * PAGE;
  const total = Number(
    (
      await db.first(
        `SELECT COUNT(*) AS n FROM inbox_threads t JOIN users u ON u.id = t.user_id ${clause}`,
        args,
      )
    )?.n,
  );
  const rows = await db.all(
    `SELECT t.*, u.name AS customer_name, u.email AS customer_email, ${previewSql}
     FROM inbox_threads t JOIN users u ON u.id = t.user_id ${clause}
     ORDER BY t.staff_unread > 0 DESC, t.last_message_at DESC LIMIT ? OFFSET ?`,
    [...args, PAGE, offset],
  );
  return {
    items: rows.map((row) => ({ ...present(row), unread: Number(row.staff_unread) > 0 })),
    total,
    pageSize: PAGE,
  };
}
async function threadOrFail(db, id) {
  const row = await db.first(
    `SELECT t.*, u.name AS customer_name, u.email AS customer_email
     FROM inbox_threads t JOIN users u ON u.id = t.user_id WHERE t.id = ?`,
    [id],
  );
  if (!row) throw notFound('Conversation not found');
  return row;
}
export async function getStaff(db, id) {
  const row = await threadOrFail(db, id);
  if (Number(row.staff_unread) > 0)
    await db.run('UPDATE inbox_threads SET staff_unread = 0 WHERE id = ?', [id]);
  return { ...present(row), unread: false, messages: await messagesOf(db, id) };
}
export async function replyStaff(db, staff, id, input = {}) {
  const row = await threadOrFail(db, id);
  const body = cleanBody(input.body);
  const at = await addMessage(db, row, 'staff', staff.name || 'Store team', body);
  await db.run(
    "UPDATE inbox_threads SET status = 'open', closed_at = NULL, last_from = 'staff', last_message_at = ?, staff_unread = 0, customer_unread = customer_unread + 1 WHERE id = ?",
    [at, id],
  );
  return getStaff(db, id);
}
export async function setClosed(db, id, closed) {
  await threadOrFail(db, id);
  await db.run(
    'UPDATE inbox_threads SET status = ?, closed_at = ?, staff_unread = 0 WHERE id = ?',
    [closed ? 'closed' : 'open', closed ? nowIso() : null, id],
  );
  if (closed && (await getInboxMode(db)).retentionDays === 0) await purgeOld(db, { force: true });
  return closed && (await getInboxMode(db)).retentionDays === 0
    ? { deleted: true }
    : getStaff(db, id);
}
