// eStore Operations Console: a page on THIS computer where you onboard customers, publish updates, renew subscriptions and more,
// with buttons instead of commands.
//
//   node console/server/index.mjs                  starts it and opens your browser
//   node console/server/index.mjs --port=4800   use another port (default 4780)
//   node console/server/index.mjs --no-open     do not open the browser; open the printed link yourself
//
// It only listens on this computer (127.0.0.1) and every request must carry a one-time key printed in the link, so other
// programs and websites cannot use it. Close the window (Ctrl+C) when you are done. Everything it does is also available
// as commands: see `node scripts/customer.mjs --help`.
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { actorStore } from './lib/actor.mjs';
import { helpIfAsked } from '../../scripts/lib/help.mjs';
import { listCustomers } from '../../scripts/lib/customers.mjs';
import * as local from './lib/local.mjs';
import { UserError } from '../../scripts/lib/subscription-core.mjs';
import * as state from '../../scripts/lib/cloudstate.mjs';
import * as db from '../../scripts/lib/db.mjs';
import * as team from '../../scripts/lib/team.mjs';
import {
  ASSETS,
  ASSET_TYPES,
  CLOUD,
  KEY,
  MEMBER_PAGE,
  PAGE,
  PORT,
  opts,
  safeEqual,
} from './config.mjs';
import { gate, identify } from './access.mjs';
import { publicHost, signing } from './routes/signing.mjs';
import { whatsappWebhook } from './routes/whatsappRelay.mjs';
import { recordAudit, statusOf } from './tasks.mjs';
import { watchOwnDomains } from './lib/ownwatch.mjs';

helpIfAsked(import.meta.url);

// The page is built, not written by hand: build it now when it is missing (a fresh copy of the project, or after an update).
if (!existsSync(PAGE)) {
  console.log('Building the Console page (one time, about a minute)…');
  const built = spawnSync('npm', ['--prefix', 'web', 'run', 'build:console'], {
    cwd: join(import.meta.dirname, '../..'),
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (built.status !== 0 || !existsSync(PAGE)) {
    console.error(
      '\n✗ The Console page could not be built. Install the project packages, then try again.\n',
    );
    process.exit(1);
  }
}

// ---- the server (this computer only) ------------------------------------------------------------------------------
const server = createServer(async (req, res) => {
  const send = (code, data, type = 'application/json') => {
    res.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' });
    res.end(type === 'application/json' ? JSON.stringify(data) : data);
  };
  try {
    const host = String(req.headers.host || '');
    if (!CLOUD && !publicHost(host) && host !== `127.0.0.1:${PORT}` && host !== `localhost:${PORT}`)
      return send(403, { error: 'Not allowed.' }); // blocks DNS-rebinding tricks
    const url = new URL(req.url, `http://${host}`);
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html'))
      return send(
        200,
        readFileSync(identify(req).role === 'member' ? MEMBER_PAGE : PAGE, 'utf8'),
        'text/html',
      );
    const asset = /^\/assets\/((?:js\/)?[\w-]+\.(css|js))$/.exec(url.pathname); // fixed shape: no dots in folders, so no path tricks
    if (req.method === 'GET' && asset) {
      const file = join(ASSETS, asset[1]);
      return existsSync(file)
        ? send(200, readFileSync(file, 'utf8'), ASSET_TYPES[asset[2]])
        : send(404, { error: 'Not found.' });
    }
    // ---- signing pages: opened from the email link, no Console sign-in. The link itself (64 random letters) is the key. ----
    if (/^\/sign(-api)?\//.test(url.pathname)) return signing(req, res, url, send);
    // WhatsApp's delivery reports: no sign-in, the app secret signature is the key
    if (url.pathname === '/wa/webhook') return whatsappWebhook(req, res, url);
    if (!url.pathname.startsWith('/api/')) return send(404, { error: 'Not found.' });
    if (!safeEqual(req.headers['x-console-key'], KEY))
      return send(401, {
        error:
          'This page was opened without its key. Close it and open the link printed in the terminal.',
      });
    if (
      !CLOUD &&
      req.method !== 'GET' &&
      req.headers.origin &&
      req.headers.origin !== `http://${host}`
    )
      return send(403, { error: 'Not allowed.' });
    let body = {};
    if (req.method !== 'GET') {
      let raw = '';
      for await (const item of req) {
        raw += item;
        if (raw.length > 1e6) throw new UserError('Too much data.');
      }
      body = raw ? JSON.parse(raw) : {};
    }
    const actor = identify(req);
    let out;
    try {
      out = await actorStore.run(actor, () =>
        gate(actor, req.method, url.pathname, body, url.searchParams),
      );
    } catch (error) {
      recordAudit(
        actor,
        req.method,
        url.pathname,
        body,
        error.status === 403 ? 'denied' : 'failed',
        error,
      );
      throw error;
    }
    recordAudit(actor, req.method, url.pathname, body, out?.needsApproval ? 'approval' : 'ok');
    if (CLOUD && req.method !== 'GET') state.saveSoon();
    send(200, out);
  } catch (error) {
    console.error(
      `[console] ${req.method} ${String(req.url).replace(/[\r\n]/g, ' ')} failed: ${String(
        error.stack || error.message || error,
      )
        .split('\n')
        .slice(0, 6)
        .join('\n')}`,
    );
    send(
      error.status ||
        (error instanceof UserError ||
        error instanceof team.TeamError ||
        /No customer|matches more|Say which/.test(error.message)
          ? 400
          : 500),
      {
        error: String(error.message || error)
          .split('\n')
          .slice(0, 4)
          .join(' '),
        ...(error.code ? { code: error.code } : {}),
        ...(error.extra || {}),
      },
    );
  }
});

for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, async () => {
    local.stopAll();
    if (CLOUD) {
      await db.flush().catch(() => {}); // save what is still waiting before the container stops
      await state.push().catch(() => {});
    }
    process.exit(0);
  });

process.on('exit', () => local.stopAll());

// one store's failure must never take every store down: log it and keep serving
for (const event of ['uncaughtException', 'unhandledRejection'])
  process.on(event, (error) => console.error(`[console] ${event}:`, error?.stack || error));

server.on('error', (event) => {
  console.error(
    event.code === 'EADDRINUSE'
      ? `\n✗ Port ${PORT} is already in use. Is the console already open? Otherwise use: node console/server/index.mjs --port=4800\n`
      : event.message,
  );
  process.exit(1);
});

server.listen(PORT, CLOUD ? '0.0.0.0' : '127.0.0.1', () => {
  watchOwnDomains();
  if (CLOUD) {
    state.markSaved();
    state.keepSaving();
    console.log(`eStore Operations Console (online) listening on ${PORT}`);
    for (const item of listCustomers()) statusOf(item).catch(() => {});
    return;
  }
  const link = `http://127.0.0.1:${PORT}/#${KEY}`;
  console.log(
    `\neStore Operations Console is running.\n\n  Open:  ${link}\n\n  Leave this window open while you work. Press Ctrl+C to stop.\n`,
  );
  for (const item of listCustomers()) statusOf(item).catch(() => {}); // warm up, so the first page is instant
  if (!opts['no-open'] && !CLOUD)
    spawn(
      process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open',
      process.platform === 'win32' ? ['/c', 'start', '', link] : [link],
      { stdio: 'ignore', detached: true },
    )
      .on('error', () => {})
      .unref();
});
