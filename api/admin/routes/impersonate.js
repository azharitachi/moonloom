// Owner only: sign in as one of the store's own people.
import { Hono } from 'hono';
import { forbidden } from '../../shared/lib/http.js';
import { startAs, targets } from '../../shared/services/accounts/impersonate.js';
import { record } from '../../shared/services/store/audit.js';

const app = new Hono();

app.use('*', async (context, next) => {
  const user = context.get('user');
  if (user.role !== 'admin') throw forbidden('Only the store owner can do this');
  if (user.imp)
    throw forbidden(
      'You are already signed in as someone else. Go back to your own account first.',
    );
  await next();
});

app.get('/', async (context) => context.json({ groups: await targets(context.get('db')) }));

app.post('/:id', async (context) => {
  const db = context.get('db');
  const owner = context.get('user');
  const result = await startAs(db, context.env, context.req.param('id'), 'the owner');
  await record(db, {
    user: owner,
    method: 'POST',
    path: context.req.path,
    status: 200,
    entity: 'sign-in',
    entityId: result.user.id,
    summary: `Signed in as ${result.user.name} (${result.user.role})`,
  });
  context.set('auditSkip', true);
  return context.json(result);
});

export default app;
