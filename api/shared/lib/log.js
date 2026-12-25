// Structured logging: one JSON line per event ({ level, event, at, ...fields }), so Workers Logs (or a terminal) can filter by event.
// Secrets are redacted by field name before anything is written. Warnings and errors always log; info only when
// LOG_REQUESTS=on (the same switch as the request log).
const SECRET = /pass(word)?|secret|token|authorization|(^|_)key$|cookie/i;
let verbose = false;
export const configureLogging = (env) => {
  verbose = env?.LOG_REQUESTS === 'on' || env?.LOG_LEVEL === 'info';
};

export function redact(text, depth = 0) {
  if (text instanceof Error)
    return {
      message: text.message,
      name: text.name,
      stack: String(text.stack || '')
        .split('\n')
        .slice(0, 4)
        .join(' | '),
    };
  if (text === null || typeof text !== 'object')
    return typeof text === 'string' && text.length > 500 ? `${text.slice(0, 500)}…` : text;
  if (depth > 3) return '[deep]';
  if (Array.isArray(text)) return text.slice(0, 20).map((item) => redact(item, depth + 1));
  return Object.fromEntries(
    Object.entries(text).map(([key, value]) => [
      key,
      SECRET.test(key) ? '[redacted]' : redact(value, depth + 1),
    ]),
  );
}

const write = (level, event, fields) => {
  const line = JSON.stringify({
    level,
    event,
    at: new Date().toISOString(),
    ...redact(fields || {}),
  });
  (level === 'error' ? console.error : level === 'warn' ? console.warn : console.log)(line);
};
export const log = {
  info: (event, fields) => verbose && write('info', event, fields),
  warn: (event, fields) => write('warn', event, fields),
  error: (event, fields) => write('error', event, fields),
};
