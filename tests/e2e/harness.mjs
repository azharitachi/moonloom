// Shared by every e2e section: test framework, API helpers and UI helpers. Add new helpers here and export them.
import { mkdirSync } from 'node:fs';

export const BASE = (process.env.E2E_URL || 'http://localhost:8799').replace(/\/$/, '');
export const ADMIN = {
  email: process.env.ADMIN_EMAIL || 'admin@moonloom.pk',
  password: process.env.ADMIN_PASSWORD || 'ChangeMe123!',
};
export const args = process.argv.slice(2);
export const headed = args.includes('--headed');
export const only = (args.find((arg) => arg.startsWith('--only=')) || '')
  .split('=')[1]
  ?.split(',')
  .filter(Boolean);
export const REPORT = 'e2e-report';
mkdirSync(REPORT, { recursive: true });

export const RUN = Date.now().toString(36);
export const shopper = {
  name: 'Ayesha Test',
  email: `ayesha.${RUN}@example.com`,
  phone: '03001234567',
  password: 'Passw0rd!x',
};
export const guest = {
  name: 'Guest Buyer',
  email: `guest.${RUN}@example.com`,
  phone: '03111234567',
  address: '12 Mall Road, Gulberg',
  city: 'Lahore',
};

// ---------------------------------------------------------------- tiny test framework
export const results = [];
export const state = { current: '' };
export const ok = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
export const eq = (value, other, msg) => {
  if (value !== other)
    throw new Error(`${msg}: expected ${JSON.stringify(other)}, got ${JSON.stringify(value)}`);
};
export const sections = [];
export const section = (name, fn) => sections.push({ name, fn });

export async function step(page, name, fn) {
  const time = Date.now();
  try {
    await fn();
    results.push({ section: state.current, name, pass: true, ms: Date.now() - time });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    const file = `${`${REPORT}/${state.current}-${name}`.replace(/[^a-z0-9/_-]+/gi, '_')}.png`;
    await page?.screenshot({ path: file, fullPage: true }).catch(() => {});
    results.push({
      section: state.current,
      name,
      pass: false,
      error: String(error.message).split('\n')[0],
      shot: file,
    });
    console.log(
      `  ✗ ${name}\n      ${String(error.message).split('\n')[0]}\n      screenshot: ${file}`,
    );
  }
}

// ---------------------------------------------------------------- API helpers (for set-up and for checking what the UI did)
export const api = {
  token: null,
  app: null,
  async appToken() {
    const response = await fetch(`${BASE}/api/app-token`, {
      method: 'POST',
      headers: { origin: BASE },
    });
    return (await response.json()).token;
  },
  async call(method, path, body, { auth = true, headers = {} } = {}) {
    const object = {
      'content-type': 'application/json',
      origin: BASE,
      'x-app-token': await this.appToken(),
      ...headers,
    };
    if (auth && this.token) object.authorization = `Bearer ${this.token}`;
    const response = await fetch(`${BASE}/api${path}`, {
      method,
      headers: object,
      body: body ? JSON.stringify(body) : undefined,
    });
    let json = null;
    try {
      json = await response.json();
    } catch {
      /* empty body */
    }
    return { status: response.status, json };
  },
  async login() {
    const response = await this.call('POST', '/auth/login', ADMIN, { auth: false });
    ok(
      response.json?.token,
      'admin login failed - is this an empty test store with the default admin?',
    );
    this.token = response.json.token;
  },
};

// ---------------------------------------------------------------- UI helpers
export const money = (number) => Number(String(number).replace(/[^\d]/g, ''));
export async function go(page, path) {
  await page.goto(BASE + path);
  await page.waitForLoadState('networkidle').catch(() => {});
}
export const field = (page, label) =>
  page
    .locator('label.field', {
      has: page.locator('.field-label', { hasText: new RegExp(`^\\s*${label}`) }),
    })
    .first();
export async function fill(page, label, value) {
  const el = field(page, label).locator('input, textarea').first();
  await el.fill(String(value));
}
export async function pickSelect(page, label, optionText) {
  await field(page, label).locator('.select-trigger').click();
  await page.getByRole('option', { name: optionText, exact: false }).first().click();
}
export async function toastSeen(page, text) {
  await page.locator('.toast, [role=status]', { hasText: text }).first().waitFor({ timeout: 8000 });
}
export async function adminLogin(page, creds = ADMIN) {
  await go(page, '/admin/login');
  await page.locator('input[type=email]').fill(creds.email);
  await page.locator('input[type=password]').fill(creds.password);
  await page.keyboard.press('Enter');
  if (creds === ADMIN)
    await page.waitForURL((url) => !url.pathname.startsWith('/admin/login'), { timeout: 10000 });
}
export async function shopperLogin(page, currentADMIN = shopper) {
  await go(page, '/login');
  await page.locator('input[type=email]').fill(currentADMIN.email);
  await page.locator('input[type=password]').fill(currentADMIN.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}
export async function cartCount(page) {
  const attribute = await page.locator('[aria-label^="Cart,"]').first().getAttribute('aria-label');
  return Number((attribute.match(/(\d+) items?/) || [0, 0])[1]);
}
export async function addFirstAvailable(page, slug) {
  await go(page, `/product/${slug}`);
  // pick the first in-stock option in every option group, then add
  for (const row of await page.locator('.chip-row').all()) {
    const chip = row.locator('button:not([disabled]):not(.disabled)').first();
    if (await chip.count()) await chip.click();
  }
  await page.getByRole('button', { name: 'Add to cart' }).click();
}
// a shopper account for this email (made if it does not exist yet); returns its token
export const shopperToken = async (email) => {
  const body = { name: 'Notify Shopper', email, phone: '03005550123', password: 'Passw0rd!x' };
  let response = await api.call('POST', '/auth/register', body, { auth: false });
  if (response.status !== 201)
    response = await api.call(
      'POST',
      '/auth/login',
      { email, password: body.password },
      { auth: false },
    );
  ok(response.json?.token, `shopper ${email}: ${response.status}`);
  return response.json.token;
};
export const productsApi = async () =>
  (await api.call('GET', '/products?limit=100', null, { auth: false })).json;

// Opens a section of the shopper's account (orders, messages, saved, addresses, prefs, profile, points).
// The side menu is used when it is showing; on a phone the section may be under "More".
export async function accountTab(page, id) {
  const tab = page.locator(`[data-testid="acct-tab-${id}"]:visible`).first();
  if (!(await tab.count())) await page.getByTestId('acct-more').click();
  await page.locator(`[data-testid="acct-tab-${id}"]:visible`).first().click();
}
