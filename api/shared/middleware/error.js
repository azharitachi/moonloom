// Turns thrown errors into JSON answers, and logs each request.
import { HttpError } from '../lib/http.js';
import { configureLogging } from '../lib/log.js';

// Every failure is written to the log (the terminal when running locally, Workers Logs on Cloudflare) with the request that caused it.
const where = (context) => `${context.req.method} ${new URL(context.req.url).pathname}`;

export function errorHandler(err, item) {
  if (err instanceof HttpError) {
    if (err.status >= 500)
      console.error(`[error] ${where(item)} -> ${err.status}: ${err.message}`, err.details ?? '');
    else if (item.env?.LOG_REQUESTS === 'on')
      console.warn(`[warn] ${where(item)} -> ${err.status}: ${err.message}`);
    return item.json({ error: err.message, details: err.details }, err.status);
  }
  if (err instanceof SyntaxError && /JSON/.test(err.message)) {
    if (item.env?.LOG_REQUESTS === 'on')
      console.warn(`[warn] ${where(item)} -> 400: the request body is not valid JSON`);
    return item.json({ error: 'The request could not be read' }, 400);
  }
  console.error(`[error] ${where(item)} -> 500: ${err?.message || err}\n${err?.stack || ''}`);
  return item.json({ error: 'Something went wrong on our side' }, 500);
}

// One line per API call, only when LOG_REQUESTS=on (the Console switches it on for stores running on this computer).
export async function requestLog(context, next) {
  configureLogging(context.env);
  if (context.env?.LOG_REQUESTS !== 'on') return next();
  const time = Date.now();
  await next();
  console.log(`[api] ${where(context)} ${context.res.status} ${Date.now() - time}ms`);
}
