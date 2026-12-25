// The Console's side of the generator: reads the store's limits, gets it running, makes an admin login, then runs the engine.
import { UserError } from '../lib/subscription-core.mjs';
import { QUESTIONS, makePlan, profileList } from './plan.mjs';
import { pickProfile } from './profiles/index.mjs';
import { generate } from './engine.mjs';

// What the generate screen shows before anything is made.
export async function describe(rec, ops, ask = {}) {
  const status = { ...(await ops.status(rec)), preset: rec.preset };
  return {
    questions: QUESTIONS,
    kinds: profileList(),
    suggested: pickProfile(status.preset, !!status.rx?.enabled).id,
    plan: makePlan(status, ask),
    limits: status.limits || {},
    usage: status.usage || {},
    live: !!(rec.live || rec.remote || rec.driver === 'pg'),
  };
}

export async function runGenerator(rec, body, log, { ops, local }) {
  const live = !!(rec.live || rec.remote || rec.driver === 'pg');
  if (live && body.confirm !== rec.slug)
    throw new UserError(
      `This is a live store. To make test data in it, type its name "${rec.slug}" to confirm.`,
    );
  const status = { ...(await ops.status(rec)), preset: rec.preset };
  const plan = makePlan(status, body);
  if (!plan.steps.some((step) => step.run))
    throw new UserError('Nothing to make: every step is off or the limits leave no room.');
  let base;
  if (live) base = String(rec.url || '').replace(/\/$/, '');
  else {
    if (!local.canRunHere(rec)) throw new UserError('This store cannot run on this computer.');
    const up =
      local.listLocal().find((item) => item.slug === rec.slug) ||
      (await local.startLocal(rec, log));
    base = String(up.url).replace(/\/$/, '');
  }
  if (!base) throw new UserError('This store has no address yet.');
  log('Making a new admin password so the generator can sign in (the old one stops working)…');
  const admin = await ops.resetAdminPassword(rec, log, '');
  log(`Making test data in ${rec.name} at ${base}`);
  const out = await generate({
    base,
    admin,
    plan,
    log,
    emit: (id, status, note) => log(`@@${JSON.stringify({ id, status, note })}`),
  });
  log(out.ok ? 'Finished.' : 'Finished, but some steps failed. See the list.');
  return { ...out, plan: { ...out.plan, steps: plan.steps } };
}
