// Checks that the tools and the Cloudflare login are ready.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { root, run } from '../subscription-core.mjs';
import { findCustomer, listCustomers } from '../customers.mjs';
import { fail, noop } from './shared.mjs';

// ---- checks + Cloudflare login ------------------------------------------------------------------------------------
export async function setupCheck() {
  const checks = [];
  const add = (id, label, ok, detail, fix = '') => checks.push({ id, label, ok, detail, fix });
  const major = Number(process.versions.node.split('.')[0]);
  add(
    'node',
    'Node.js',
    major >= 18,
    `version ${process.versions.node}`,
    'Install Node.js 18 or newer from nodejs.org, then run this again.',
  );
  add(
    'deps',
    'Project files installed',
    existsSync(join(root, 'node_modules')) && existsSync(join(root, 'web/node_modules')),
    '',
    'Open a terminal in the project folder and run:  npm install && npm --prefix web install',
  );
  let who = '';
  let wranglerOk = false;
  try {
    await run('npx', ['wrangler', '--version'], { timeout: 20000 });
    wranglerOk = true;
  } catch {
    /* reported below */
  }
  add('wrangler', 'Cloudflare tool (wrangler)', wranglerOk, '', 'Run:  npm install');
  let account = false;
  if (wranglerOk) {
    try {
      who = await run('npx', ['wrangler', 'whoami'], { timeout: 15000 });
      account =
        /associated with the email|You are logged in/i.test(who) && !/not authenticated/i.test(who);
    } catch {
      /* not logged in */
    }
  }
  const email = (who.match(/email\s+([^\s]+@[^\s]+?)[.\s]/i) || [])[1] || '';
  add(
    'cloudflare',
    'Connected to Cloudflare',
    account,
    account ? (email ? `signed in as ${email}` : 'signed in') : 'not connected yet',
    process.env.MOONLOOM_CLOUD === '1'
      ? 'Paste a Cloudflare access token in the token box on this page and press Save. See the README ("Online console") for the permissions it needs.'
      : 'Press "Connect Cloudflare". A browser window opens: sign in and allow access.',
  );
  return checks;
}

// What wrangler really complained about: its error lines and the line after each, not just the last two lines of the output.
export function why(error) {
  const lines = String(error.message || error)
    .split('\n')
    .map((part) => part.trim())
    .filter(Boolean);
  const hits = lines.filter(
    (line, index) =>
      /error|code:|permission|authent|account|forbidden|denied|token/i.test(line) ||
      /error/i.test(lines[index - 1] || ''),
  );
  return (hits.length ? hits : lines).slice(0, 6).join(' | ').slice(0, 600);
}

export const connectCloudflare = (log = noop) =>
  process.env.MOONLOOM_CLOUD === '1'
    ? fail(
        'Online, Cloudflare is connected with an access token instead of a browser sign-in. Paste it in the Cloudflare access token box below (Setup), press Save, then check again.',
      )
    : run('npx', ['wrangler', 'login'], { log, env: { BROWSER: process.env.BROWSER || '' } });

export { findCustomer, listCustomers };
