import { describe, readableBody, record, redact } from '../services/store/audit.js';

// Staff only: shoppers' own orders and accounts are already their own record. Reading is never logged.
const CHANGES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const QUIET = /^\/api\/(app-token|auth\/(register|me)|payments\/|cart\/|branches\/options)/;

export async function auditTrail(context, next) {
  const { method } = context.req;
  const url = new URL(context.req.url);
  const path = url.pathname;
  const user = context.get('user');
  const wantsChange = CHANGES.has(method) && user && user.role !== 'customer' && !QUIET.test(path);
  const body = wantsChange ? await readableBody(context) : null;
  await next();
  try {
    if (path === '/api/auth/login' && method === 'POST' && context.res.status === 200) {
      const currentUser = (await context.res.clone().json())?.user;
      if (currentUser && currentUser.role !== 'customer')
        await record(context.get('db'), {
          user: currentUser,
          method,
          path,
          status: 200,
          entity: 'sign-in',
          summary: 'Signed in',
        });
      return;
    }
    if (!wantsChange || context.res.status >= 400 || context.get('auditSkip')) return;
    const currentDescribe = describe(method, path);
    await record(context.get('db'), {
      user,
      method,
      path,
      status: context.res.status,
      ...currentDescribe,
      // a route that knows better can say what it did (set after the work is done)
      summary: context.get('auditSummary') || currentDescribe.summary,
      detail: context.get('auditDetail') || redact(body),
    });
  } catch {
    /* never turn a history problem into an error for the person working */
  }
}
