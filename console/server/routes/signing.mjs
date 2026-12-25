// The signing pages that the emailed link opens. They need no Console sign-in: the link carries 64 random letters and works once.
//   GET  /sign/<link>      the page (document, name box, "I agree and sign")
//   GET  /sign-api/<link>  the document as data
//   POST /sign-api/<link>  { name }  records the signature
// Opening the page never signs anything (mail programs often open links to check them); only the button does.
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import * as team from '../../../scripts/lib/team.mjs';
import * as esign from '../lib/esign.mjs';
import { CLOUD, KEY, safeEqual } from '../config.mjs';
import { recordAudit } from '../tasks.mjs';

// The address people open the link at, when the Console is not the online one (a tunnel or a server you run yourself).
export const publicHost = (host) => {
  try {
    return (
      !!process.env.CONSOLE_PUBLIC_URL && new URL(process.env.CONSOLE_PUBLIC_URL).host === host
    );
  } catch {
    return false;
  }
};

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 60;
const seen = new Map(); // address -> { count, since }
function tooMany(address, now = Date.now()) {
  const entry = seen.get(address);
  if (!entry || now - entry.since > WINDOW_MS) {
    seen.set(address, { count: 1, since: now });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

const AUDIT_PATH = {
  agreement: () => '/api/sign/agreement',
  contract: (record) => `/api/contracts/${record.slug}/sign`,
  handover: (record) => `/api/contracts/${record.slug}/handover-sign`,
};

export async function signing(req, res, url, send) {
  // the online Console: only requests that came through its gate (which adds the key); elsewhere: only when a public address is set
  if (CLOUD ? !safeEqual(req.headers['x-console-key'], KEY) : !process.env.CONSOLE_PUBLIC_URL)
    return send(404, { error: 'Not found.' });
  const token = url.pathname.split('/').pop();
  const ip = String((CLOUD && req.headers['x-console-ip']) || req.socket.remoteAddress || '');
  const agent = String(req.headers['user-agent'] || '');
  if (tooMany(ip))
    return send(429, { error: 'Too many tries. Wait a few minutes and open the link again.' });
  if (url.pathname.startsWith('/sign/')) {
    if (req.method !== 'GET') return send(405, { error: 'Not allowed.' });
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'x-frame-options': 'DENY',
      'content-security-policy':
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
    });
    return res.end(esign.PAGE);
  }
  try {
    if (req.method === 'GET') return send(200, await esign.open(token));
    if (req.method !== 'POST') return send(405, { error: 'Not allowed.' });
    let raw = '';
    for await (const part of req) {
      raw += part;
      if (raw.length > 1e4) throw new UserError('Too much data.');
    }
    const body = raw ? JSON.parse(raw) : {};
    const done = await esign.complete(token, { name: body.name, ip, agent });
    const { record } = done;
    recordAudit(
      { email: record.email, role: record.kind === 'agreement' ? 'manager' : 'signer', ip, agent },
      'POST',
      AUDIT_PATH[record.kind](record),
      { name: record.name },
      'ok',
    );
    return send(200, { ok: true, title: done.title });
  } catch (error) {
    const known = error instanceof UserError || error instanceof team.TeamError;
    return send(known ? 400 : 500, {
      error: known ? error.message : 'Something went wrong. Please try again.',
    });
  }
}
