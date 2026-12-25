// Owner only: the team of staff logins and what each may do.
import { Hono } from 'hono';
import { forbidden, notFound, readJson } from '../../shared/lib/http.js';
import { ACTION_LABELS, AREAS } from '../../shared/lib/permissions.js';
import { sendStaffInvite } from '../../shared/services/email/index.js';
import { getTeamMode } from '../../shared/services/team/access.js';
import * as team from '../services/team/index.js';

const app = new Hono();

app.use('*', async (context, next) => {
  if (context.get('user').role !== 'admin') throw forbidden('Only the owner can manage the team');
  await next();
});

// What the Team page needs: is it on, the limit, who is on it, and the list of things a person can be allowed to do.
app.get('/', async (context) => {
  const db = context.get('db');
  const mode = await getTeamMode(db);
  return context.json({
    enabled: mode.enabled,
    limit: mode.max,
    areas: AREAS,
    labels: ACTION_LABELS,
    members: mode.enabled ? await team.list(db) : [],
  });
});

app.use('*', async (context, next) => {
  if (!(await getTeamMode(context.get('db'))).enabled)
    throw notFound('Team logins are not turned on for this store.');
  await next();
});

const baseOf = (context) =>
  (context.env.PUBLIC_URL || new URL(context.req.url).origin).replace(/\/$/, '');

// The email goes out in the background; the owner is told if it could not be sent.
async function invite(context, { member, token }) {
  const link = `${baseOf(context)}/admin/reset-password?token=${token}`;
  let sent = false;
  try {
    sent = !!(await sendStaffInvite(context, member, link))?.ok;
  } catch (error) {
    console.error('staff invite failed', error.message);
  }
  return { member, emailed: sent };
}

app.post('/members', async (context) =>
  context.json(
    await invite(context, await team.add(context.get('db'), await readJson(context))),
    201,
  ),
);
app.put('/members/:id', async (context) =>
  context.json({
    member: await team.setPermissions(
      context.get('db'),
      context.req.param('id'),
      await readJson(context),
    ),
  }),
);
app.post('/members/:id/invite', async (context) =>
  context.json(
    await invite(context, await team.reinvite(context.get('db'), context.req.param('id'))),
  ),
);
app.post('/members/:id/revoke', async (context) =>
  context.json({ member: await team.revoke(context.get('db'), context.req.param('id')) }),
);
app.post('/members/:id/restore', async (context) =>
  context.json({ member: await team.restore(context.get('db'), context.req.param('id')) }),
);
app.delete('/members/:id', async (context) => {
  await team.remove(context.get('db'), context.req.param('id'));
  return context.json({ ok: true });
});

export default app;
