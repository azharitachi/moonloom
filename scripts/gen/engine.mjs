// Runs a plan against a running store over HTTP, exactly like the apps do, and reports each step as it goes.
import { randomBytes } from 'node:crypto';
import { makeClient } from '../demo/lib.mjs';
import { STEPS } from './steps.mjs';
import { profileById } from './profiles/index.mjs';

export { GEN_MAIL, GEN_PASSWORDS } from './constants.mjs';

// A short word put into every name and email the generator makes, so its data is easy to find and tell apart from real data.
const newTag = () => randomBytes(2).toString('hex');

// events: { step(id, status, note) } where status is running | done | failed | skipped
export async function generate({
  base,
  admin,
  plan,
  tag = newTag(),
  log = () => {},
  emit = () => {},
}) {
  const client = makeClient(base);
  const token = await client.login(admin.email, admin.password);
  if (!token)
    throw new Error(
      `The admin login ${admin.email} did not work. Make a new admin password and try again.`,
    );
  const as = client.as(token);
  const settings = (await as('GET', '/settings?parts=all')).json || {};
  const ctx = {
    base,
    tag,
    client,
    token,
    admin: as,
    plan,
    profile: profileById(plan.profile.id),
    flags: {
      branches: !!settings.branches,
      pos: !!settings.pos,
      warehouses: !!settings.warehouses,
      rx: !!settings.rx,
    },
    logins: [
      {
        role: 'Admin',
        email: admin.email,
        password: admin.password,
        where: `${base}/admin`,
        note: 'owner of the store',
      },
    ],
    made: {},
    products: [],
    planned: new Map(), // variant id -> the stock meant for it
    shoppers: [],
    branches: [],
    warehouses: [],
    orders: [],
    warnings: [],
    log,
    login(role, email, password, where, note = '') {
      this.logins.push({ role, email, password, where, note });
    },
    count(what, number = 1) {
      this.made[what] = (this.made[what] || 0) + number;
    },
  };
  const out = { tag, plan: { profile: plan.profile, counts: plan.counts }, steps: [] };
  for (const step of plan.steps) {
    if (!step.run) {
      emit(step.id, 'skipped', step.why);
      out.steps.push({ id: step.id, label: step.label, status: 'skipped', note: step.why });
      continue;
    }
    emit(step.id, 'running', '');
    const before = JSON.stringify(ctx.made);
    try {
      const note = await STEPS[step.id](ctx);
      const status = note?.skipped ? 'skipped' : 'done';
      const text =
        note?.skipped ||
        note?.note ||
        (typeof note === 'string' ? note : summary(before, ctx.made));
      emit(step.id, status, text);
      out.steps.push({ id: step.id, label: step.label, status, note: text });
    } catch (error) {
      const text = String(error.message || error).split('\n')[0];
      log(`✗ ${step.label}: ${text}`);
      emit(step.id, 'failed', text);
      out.steps.push({ id: step.id, label: step.label, status: 'failed', note: text });
    }
  }
  out.logins = ctx.logins;
  out.made = ctx.made;
  out.warnings = ctx.warnings;
  out.shop = base;
  out.ok = out.steps.every((step) => step.status !== 'failed');
  return out;
}

function summary(beforeJson, now) {
  const before = JSON.parse(beforeJson);
  return Object.entries(now)
    .filter(([key, value]) => value !== (before[key] || 0))
    .map(([key, value]) => `${value - (before[key] || 0)} ${key}`)
    .join(', ');
}
