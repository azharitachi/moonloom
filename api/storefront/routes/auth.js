// Shopper: register, log in, forgot and reset password.
import { Hono } from 'hono';
import { requireAuth } from '../../shared/middleware/auth.js';
import { notFound } from '../../shared/lib/http.js';
import { queueEmail, sendPasswordReset } from '../../shared/services/email/index.js';
import * as authService from '../../shared/services/accounts/auth.js';
import { expiredError, maintenanceError } from '../../shared/services/store/subscription.js';
import * as reset from '../../shared/services/accounts/passwordReset.js';
import * as users from '../../shared/repos/userRepo.js';
import { exchangeCode } from '../../shared/services/accounts/impersonate.js';
import { record } from '../../shared/services/store/audit.js';

const app = new Hono();

app.post('/register', async (context) => {
  const result = await authService.register(
    context.get('db'),
    context.env,
    await context.req.json(),
  );
  queueEmail(context, 'welcome', { user: result.user });
  return context.json(result, 201);
});

app.post('/login', async (context) => {
  const result = await authService.login(context.get('db'), context.env, await context.req.json());
  const sub = context.get('subscription');
  if (sub && !sub.active)
    throw result.user.role === 'admin' ? expiredError(sub) : maintenanceError();
  return context.json(result);
});

// The Console opened this store as its admin: swap the one-time code for a login.
app.post('/impersonate', async (context) => {
  const db = context.get('db');
  const { code } = await context.req.json();
  const { by, ...result } = await exchangeCode(db, context.env, code);
  const sub = context.get('subscription');
  if (sub && !sub.active) throw expiredError(sub);
  await record(db, {
    user: result.user,
    method: 'POST',
    path: '/api/auth/impersonate',
    status: 200,
    entity: 'sign-in',
    summary: `Signed in from the Console by ${by}`,
  });
  return context.json({ ...result, impersonating: by });
});

// Always the same answer, so the form never shows which emails have an account.
const SENT = {
  ok: true,
  message: 'If that email has an account, we have sent a link to reset the password.',
};

app.post('/forgot', async (context) => {
  const found = await reset.request(context.get('db'), (await context.req.json()).email);
  if (found) {
    const base = (context.env.PUBLIC_URL || new URL(context.req.url).origin).replace(/\/$/, '');
    const link = `${base}${reset.resetPath(found.user.role)}?token=${found.token}`;
    const job = sendPasswordReset(context, found.user, link).catch((error) =>
      console.error('reset email failed', error.message),
    );
    try {
      context.executionCtx.waitUntil(job);
    } catch {
      await job; // local/test: no execution context, so wait for it
    }
  }
  return context.json(SENT);
});

app.get('/reset/:token', async (context) =>
  context.json(await reset.check(context.get('db'), context.req.param('token'))),
);

app.post('/reset', async (context) => {
  const { token, password } = await context.req.json();
  const user = await reset.complete(context.get('db'), token, password);
  return context.json({ ok: true, role: user.role });
});

app.get('/me', requireAuth, async (context) => {
  const user = await users.findById(context.get('db'), context.get('user').id);
  if (!user) throw notFound('Account not found');
  return context.json({ user, impersonating: context.get('user').imp || null });
});

export default app;
