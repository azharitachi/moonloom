// The Console's start-up settings: port, online or local mode, the one-time key, the Cloudflare account, and where the page files are.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { loadSettings } from '../../scripts/lib/customers.mjs';
import { parseArgs, root } from '../../scripts/lib/subscription-core.mjs';

export const { opts } = parseArgs();

export const PORT = Number(opts.port && opts.port !== true ? opts.port : 4780);

// Online mode (inside the Cloudflare container): the gate Worker has already checked the password and the emailed code, and
// presents GATE_SECRET with every request. There are no practice stores here.
export const CLOUD = process.env.MOONLOOM_CLOUD === '1';

export const KEY = CLOUD ? String(process.env.GATE_SECRET || '') : randomBytes(18).toString('hex');

if (CLOUD && KEY.length < 24) {
  console.error('GATE_SECRET is missing.');
  process.exit(1);
}

export const safeEqual = (value, other) => {
  const item = Buffer.from(String(value || ''));
  const year = Buffer.from(String(other));
  return item.length === year.length && timingSafeEqual(item, year);
};

// Online: the Cloudflare token lives in the console's own settings (Setup page), saved with the rest of its state.
export const useSavedToken = () => {
  if (!CLOUD) return;
  const { cfToken } = loadSettings();
  if (cfToken) {
    process.env.CLOUDFLARE_API_TOKEN = cfToken;
    const chosen = loadSettings().cfAccount; // typed on the Setup page: wins over looking it up
    if (chosen) process.env.CLOUDFLARE_ACCOUNT_ID = chosen;
    else findAccount(cfToken);
  } else if (!process.env.MOONLOOM_ENV_TOKEN) delete process.env.CLOUDFLARE_API_TOKEN;
};

// wrangler asks Cloudflare "which accounts do you belong to?" unless it is told the account, and that needs an extra permission
// (User > Memberships > Read). So the console asks once (Account Settings > Read, already needed) and tells wrangler the account.
const ACCOUNT_FROM_DEPLOY = !!process.env.CLOUDFLARE_ACCOUNT_ID;

function findAccount(token) {
  if (ACCOUNT_FROM_DEPLOY) return;
  fetch('https://api.cloudflare.com/client/v4/accounts?per_page=50', {
    headers: { authorization: `Bearer ${token}` },
  })
    .then((response) => response.json())
    .then((data) => {
      const list = data.result || [];
      if (list.length === 1) process.env.CLOUDFLARE_ACCOUNT_ID = list[0].id;
      else if (!list.length) delete process.env.CLOUDFLARE_ACCOUNT_ID;
    })
    .catch(() => {});
}

if (CLOUD && process.env.CLOUDFLARE_API_TOKEN) process.env.MOONLOOM_ENV_TOKEN = '1';

// a token given at deploy time stays unless one is saved
useSavedToken();

// The page is the React app built from web/src/console (`npm --prefix web run build:console`): one HTML file and hashed
// script and style files under assets/. Everyone gets the same page; the app asks who is signed in and shows their screens.
export const PAGE = join(root, 'console/ui/dist/console.html');
export const MEMBER_PAGE = join(root, 'console/ui/dist/member.html');

export const ASSETS = join(root, 'console/ui/dist/assets');

// the page's script and style files: console/ui/dist/assets/*.js and *.css
export const ASSET_TYPES = { css: 'text/css', js: 'text/javascript' };
