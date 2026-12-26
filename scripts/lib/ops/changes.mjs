// The settings of a store the operator can change (name, look, owner, plan) and what each change needs afterwards.
import { randomBytes } from 'node:crypto';
import * as migrations from '../migrations.mjs';
import { actorStore, actorName } from '../../../console/server/lib/actor.mjs';
import {
  connect,
  describeTarget,
  hasSubscriptionTable,
  lit,
  periodFrom,
  readSubscription,
  writeSubscription,
} from '../subscription-core.mjs';
import { appVersion, loadSettings } from '../customers.mjs';
import { hashPassword } from '../../../api/shared/lib/password.js';
import { customerTarget, fail, noop } from './shared.mjs';
import { summarise } from './inspect.mjs';

// ---- the things you can change ----------------------------------------------------------------------------------
// action: extend {months|days} | set {until} | expire | support {support_*} ; returns { before, after }
export async function changeSubscription(rec, action, options = {}, log = noop) {
  const tz = options.tz || loadSettings().tz || '+05:00';
  const db = await connect(customerTarget(rec));
  try {
    const row = await readSubscription(db);
    if (!row) fail('This store has no subscription yet.');
    const next = { ...row };
    const now = Date.now();
    if (action === 'extend') {
      if (!options.months && !options.days) fail('Say how long to add (months or days).');
      next.expires_at = new Date(
        periodFrom(
          Math.max(now, Date.parse(row.expires_at)),
          { months: options.months, days: options.days },
          tz,
        ),
      ).toISOString(); // renewing early keeps the days already paid
    } else if (action === 'set') {
      if (!options.until) fail('Say the new end date.');
      next.expires_at = new Date(periodFrom(now, { until: options.until }, tz)).toISOString();
    } else if (action === 'expire') {
      next.expires_at = new Date(now - 1000).toISOString();
    } else if (action === 'support') {
      for (const item of [
        'support_name',
        'support_email',
        'support_phone',
        'support_whatsapp',
        'support_hours',
      ])
        if (options[item] !== undefined)
          next[item] =
            item === 'support_whatsapp'
              ? String(options[item]).replace(/\D/g, '')
              : String(options[item]).trim();
    } else fail(`Unknown action "${action}".`);
    if (options.plan) next.plan = String(options.plan);
    if (options.dry) return { before: summarise(row, tz), after: summarise(next, tz), dry: true };
    await writeSubscription(db, next, action, options.note || '');
    log(
      `Saved. ${action === 'expire' ? 'The shop now shows the maintenance page and the admin cannot sign in.' : 'It takes effect straight away.'}`,
    );
    return { before: summarise(row, tz), after: summarise(next, tz) };
  } finally {
    await db.close();
  }
}

// One line in the store's own Activity page for something the Console did to it, in the name of the person who did it.
export const auditSql = (method, entity, summary, detail = {}) => {
  const store = actorStore.getStore();
  const who = actorName(store) || 'Moonloom Console';
  return `INSERT INTO audit_log (id, at, user_email, role, method, path, status, entity, summary, detail) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, ${lit(who)}, ${lit(store?.role === 'manager' ? 'sales partner' : store?.role || 'console')}, ${lit(method)}, '', 200, ${lit(entity)}, ${lit(summary)}, ${lit(JSON.stringify(detail))});`;
};

export async function audit(rec, method, entity, summary, detail) {
  try {
    const db = await connect(customerTarget(rec));
    try {
      await db.exec(auditSql(method, entity, summary, detail));
    } finally {
      await db.close();
    }
  } catch {
    /* the history is a nicety */
  }
}

export async function migrate(rec, log = noop) {
  log(`Updating the database (${describeTarget(customerTarget(rec))})`);
  const db = await connect(customerTarget(rec));
  try {
    let ran;
    try {
      ran = await migrations.migrate(db, { log });
    } catch (error) {
      if (/has run migrations this code does not have/.test(error.message))
        fail(
          `This store's database is newer than the Console you are using (this Console is version ${appVersion()}). ${error.message.match(/\(([^)]*)\)/)?.[0] || ''}\n\nUpdate the Console first, then update the store:\n  online Console: run  node scripts/cloud-console-sync.mjs  on your computer (it rebuilds and publishes the Console)\n  local Console: use the newest project files.\n\nNothing was changed on the store.`,
        );
      throw error;
    }
    if (!(await hasSubscriptionTable(db))) fail('The database update did not finish.');
    if (ran.length)
      await db
        .exec(
          auditSql('MIGRATE', 'database', `Database updated to ${ran.at(-1)}`, {
            version: appVersion(),
            updates: ran.length,
          }),
        )
        .catch(() => {}); // the history table comes with 0009; older code paths just skip it
    log(
      ran.length
        ? `Database updated (${ran.join(', ')}). No data was removed.`
        : 'Database is up to date. No data was changed or removed.',
    );
    return ran;
  } finally {
    await db.close();
  }
}

export async function resetAdminPassword(rec, log = noop, email = '') {
  const db = await connect(customerTarget(rec));
  try {
    const admins = await db.rows(
      "SELECT id, email FROM users WHERE role = 'admin' ORDER BY created_at",
    );
    if (!admins.length) fail('This store has no admin account.');
    const who = email
      ? admins.find((admin) => admin.email.toLowerCase() === email.toLowerCase())
      : admins[0];
    if (!who)
      fail(
        `No admin with the email ${email}. Admins: ${admins.map((admin) => admin.email).join(', ')}`,
      );
    const password = randomBytes(9).toString('base64url');
    await db.exec(
      `UPDATE users SET password_hash = ${lit(await hashPassword(password))} WHERE id = ${lit(who.id)};`,
    );
    log(`New password set for ${who.email}.`);
    return { email: who.email, password };
  } finally {
    await db.close();
  }
}
