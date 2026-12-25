// Keeps the API for our own pages: checks where a request comes from and that it carries the app token.
import { HttpError } from '../lib/http.js';
import { checkAppToken } from '../lib/appToken.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
const clean = (text) =>
  String(text || '')
    .split(',')
    .map((part) => part.trim().replace(/\/$/, ''))
    .filter(Boolean);

// The site's own address plus anything listed in APP_ORIGINS (comma separated).
const allowedOrigins = (context) => [
  new URL(context.req.url).origin,
  ...clean(context.env.APP_ORIGINS),
];

// Local development only: the Vite dev server (another port on localhost) is the app.
const isLocalhost = (origin) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
const runningLocally = (context) => isLocalhost(new URL(context.req.url).origin);
export const originOk = (item, origin) =>
  allowedOrigins(item).includes(origin) || (runningLocally(item) && isLocalhost(origin));

function callerOrigin(context) {
  const origin = context.req.header('origin');
  if (origin) return origin;
  try {
    return new URL(context.req.header('referer')).origin;
  } catch {
    return '';
  }
}
export const fromApp = (item) => originOk(item, callerOrigin(item));

export const clientIp = (context) =>
  context.req.header('cf-connecting-ip') ||
  (context.req.header('x-forwarded-for') || '').split(',')[0].trim() ||
  '';

// Use on routes that change data. `flag` is an env variable: set it to "off" to disable the check.
//   1. the browser must say the request comes from the app (Origin / Referer)
//   2. it must carry a valid, unexpired X-App-Token that only POST /api/app-token hands out
export const appOnly = (flag) => async (context, next) => {
  if (SAFE.has(context.req.method) || String(context.env[flag] || 'on').toLowerCase() === 'off')
    return next();
  if (!fromApp(context))
    throw new HttpError(403, 'This action is only available from the store application', {
      code: 'not_app',
    });
  if (!(await checkAppToken(context.env, context.req.header('x-app-token')))) {
    throw new HttpError(403, 'Your session expired. Please try again.', { code: 'app_token' });
  }
  return next();
};
