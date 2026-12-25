// Two steps for the actions that create, change, switch off or delete a store (add, update, update all, switch off, delete, change settings).
//   1. the first request is not carried out: we email a 6-digit code to the signed-in person and answer "code needed"
//   2. the page asks for the code and sends the same request again with it; only then does it happen
// So a copy of the session or key alone is not enough: whoever holds it also needs the mailbox of the person it belongs to.
// The code works once, for 10 minutes, for exactly that request (same action, same store, same entries), and 5 wrong tries cancel it.
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import * as db from '../../../scripts/lib/db.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import * as bill from './invoices.mjs';
import { Denied } from '../errors.mjs';

const KIND = 'stepup';
const MINUTES = 10;
const MAX_TRIES = 5;

// the actions that need the emailed code
const GUARDED = [
  /^\/api\/onboard$/,
  /^\/api\/customers\/[a-z0-9-]+\/update$/,
  /^\/api\/customers\/update-all$/,
  /^\/api\/customers\/[a-z0-9-]+\/(delete|expire|env)$/,
  /^\/api\/update-all$/,
];
export const needsCode = (method, path) =>
  method === 'POST' && process.env.MOONLOOM_STEPUP !== 'off' && GUARDED.some((re) => re.test(path));

const sha = (text) => createHash('sha256').update(String(text)).digest('hex');
const stable = (value) =>
  JSON.stringify(value, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([left], [right]) => left.localeCompare(right)),
        )
      : item,
  );
const fingerprint = (email, method, path, body) =>
  sha(`${email}\n${method}\n${path}\n${stable(body || {})}`);
const maskEmail = (email) =>
  email.replace(
    /^(.)(.*)(@.*)$/,
    (_, first, middle, rest) => first + '•'.repeat(Math.min(middle.length, 6)) + rest,
  );
const same = (left, right) => {
  const one = Buffer.from(String(left));
  const two = Buffer.from(String(right));
  return one.length === two.length && timingSafeEqual(one, two);
};

function sweep(now) {
  for (const item of db.all(KIND))
    if (new Date(item.value.expiresAt) < now || item.value.used) db.del(KIND, item.key);
}

// Emails a new code for this request. Returns what the page needs to ask for it.
async function issue(actor, method, path, body, describe, now) {
  if (!actor.email.includes('@'))
    throw new UserError('Your account has no email address, so a code cannot be sent.');
  if (!bill.emailReady())
    throw new UserError(
      'Adding, changing, switching off or deleting a store needs a code sent to your email, and email is not set up yet. Fill in Setup → Billing and emails (business name, email and Resend key) first.',
    );
  sweep(now);
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  const id = randomBytes(8).toString('hex');
  const expiresAt = new Date(now.getTime() + MINUTES * 60000).toISOString();
  db.put(KIND, id, {
    id,
    email: actor.email,
    fingerprint: fingerprint(actor.email, method, path, body),
    codeHash: sha(`${id}:${code}`),
    tries: 0,
    expiresAt,
  });
  const action = describe();
  const text = `Your code is ${code}\n\nIt is for: ${action}\nAsked by: ${actor.email}${actor.ip ? ` from ${actor.ip}` : ''}\n\nIt works once and for ${MINUTES} minutes. If you did not just ask for this, do not share the code: someone has your Console session, so change your password.`;
  await bill.sendMail({
    to: actor.email,
    subject: `Your code: ${action}`,
    text,
    html: `<div style="font:15px/1.5 Segoe UI,Helvetica,Arial,sans-serif;color:#20244A"><p>Your code to confirm: <b>${action.replace(/[<>&]/g, '')}</b></p><p style="font:700 30px monospace;letter-spacing:6px">${code}</p><p>It works once and for ${MINUTES} minutes. If you did not just ask for this, do not share it: someone has your Console session, so change your password.</p></div>`,
  });
  return { id, sentTo: maskEmail(actor.email), expiresAt };
}

// Called before the action runs. Returns when the code was right; otherwise throws (and, with no code yet, emails one).
export async function require_(actor, method, path, body, describe, now = new Date()) {
  const given = actor.confirm || {};
  if (!given.id || !given.code) {
    const out = await issue(actor, method, path, body, describe, now);
    throw new Denied('Enter the code we emailed you to go on.', 428, 'code_required', out);
  }
  const record = db.get(KIND, String(given.id));
  const fail = (message) => new Denied(message, 403, 'code_wrong');
  if (!record || record.used || new Date(record.expiresAt) < now)
    throw fail('That code has expired. Start again to get a new one.');
  if (
    record.email !== actor.email ||
    record.fingerprint !== fingerprint(actor.email, method, path, body)
  )
    throw fail('That code was sent for something else. Start again to get a new one.');
  if (!same(record.codeHash, sha(`${record.id}:${String(given.code).replace(/\s/g, '')}`))) {
    const tries = record.tries + 1;
    if (tries >= MAX_TRIES) {
      db.del(KIND, record.id);
      throw fail('Too many wrong codes. Start again to get a new one.');
    }
    db.put(KIND, record.id, { ...record, tries });
    throw fail(`That code is not right. ${MAX_TRIES - tries} tries left.`);
  }
  db.put(KIND, record.id, { ...record, used: true }); // works once
}
