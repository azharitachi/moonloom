// Routes: the history of tasks, the audit trail, running tasks and bulk actions.
import { actorStore } from '../lib/actor.mjs';
import * as ops from '../../../scripts/lib/ops/index.mjs';
import * as local from '../lib/local.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import * as db from '../../../scripts/lib/db.mjs';
import * as team from '../../../scripts/lib/team.mjs';
import { WHOLE } from '../lib/joblocks.mjs';
import { seen } from '../access.mjs';
import { jobs, launch, startJob } from '../tasks.mjs';
import { Denied, NOT_HANDLED } from '../errors.mjs';

// History of tasks, the audit trail, running tasks and bulk actions.
export async function activityRoutes({ method, path, body, query, m: match }) {
  if (method === 'GET' && path === '/api/activity') {
    const mine = actorStore.getStore();
    const visible = await seen();
    const list = db
      .all('activity')
      .map((item) => item.value)
      .filter((item) => !visible.hides(item))
      .filter((item) => mine?.role !== 'manager' || item.by === mine.email)
      .map((item) => ({
        ...item,
        log: undefined,
        // a task that was running when the Console stopped never finished
        status: item.status === 'running' && !jobs.has(item.id) ? 'interrupted' : item.status,
      }))
      .sort((left, right) => String(right.startedAt).localeCompare(String(left.startedAt)));
    return {
      tasks: list.slice(0, Math.min(500, Number(query.get('limit')) || 200)),
      stores: [...new Set(list.map((item) => item.store).filter(Boolean))].sort(),
      people: [...new Set(list.map((item) => item.by).filter(Boolean))].sort(),
    };
  }
  // ---- the audit trail: every change people made in the Console (owners and admins only) ----
  if (method === 'GET' && path === '/api/audit') {
    if (!team.isApprover(actorStore.getStore()?.role || 'owner'))
      throw new Denied('Only an admin can see the audit trail.');
    const visible = await seen();
    const list = db
      .all('audit')
      .map((item) => item.value)
      .filter((item) => !visible.hides(item))
      .sort((left, right) => String(right.at).localeCompare(String(left.at)));
    return {
      entries: list.slice(0, Math.min(1000, Number(query.get('limit')) || 300)),
      people: [...new Set(list.map((item) => item.by))].sort(),
      stores: [...new Set(list.map((item) => item.store).filter(Boolean))].sort(),
      total: list.length,
    };
  }
  if (method === 'GET' && /^\/api\/activity\/[a-f0-9]+$/.test(path)) {
    const value = db.get('activity', path.split('/').pop());
    const mine = actorStore.getStore();
    if (
      !value ||
      (await seen()).hides(value) ||
      (mine?.role === 'manager' && value.by !== mine.email)
    )
      throw new UserError('Unknown task.');
    const live = jobs.get(value.id);
    return {
      ...value,
      status: value.status === 'running' && !live ? 'interrupted' : value.status,
      log: live ? live.lines.join('\n').slice(-8000) : value.log,
    };
  }
  if (method === 'GET' && path === '/api/jobs') {
    const visible = await seen();
    return {
      jobs: [...jobs.values()]
        .filter((item) => !visible.hides({ by: item.by, role: item.role, store: item.store }))
        .slice(-15)
        .reverse()
        .map((item) => ({
          id: item.id,
          title: item.title,
          status: item.status,
          startedAt: item.startedAt,
          error: item.error,
          who: visible.own ? item.who : '',
        })),
    };
  }
  if (method === 'POST' && path === '/api/stop-all') {
    const visible = await seen();
    if (visible.hidden.size)
      for (const customer of visible.customers) local.stopLocal(customer.slug);
    else local.stopAll();
    return { ok: true };
  }
  if (method === 'POST' && path === '/api/update-all') {
    const targets = (await seen()).customers; // stores this person cannot see are left alone
    return {
      job: startJob('Update all stores', async (log) => {
        for (const target of targets) {
          log(`── ${target.name}`);
          try {
            await ops.deploy(target, log);
          } catch (error) {
            log(`✗ ${target.name}: ${String(error.message).split('\n')[0]}`);
          }
        }
      }),
    };
  }
  if (process.env.MOONLOOM_ROLES_TEST === '1' && method === 'POST' && path === '/api/_test/task') {
    // only exists in tests: a task that takes `ms` milliseconds, on one store (or everything when key is empty)
    return {
      job: launch(
        String(body.title || 'Test task'),
        () => new Promise((resolve) => setTimeout(resolve, Number(body.ms) || 50)),
        body.key || WHOLE,
      ),
    };
  }
  return NOT_HANDLED;
}
