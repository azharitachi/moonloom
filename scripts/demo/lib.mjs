// Small API client and helpers shared by the demo-activity steps. Talks to a running store over HTTP, exactly like the apps do.
import { readFileSync } from 'node:fs';

export const PASSWORDS = {
  customer: 'Customer@123',
  cashier: 'Cashier@123',
  manager: 'Manager@123',
  pharmacist: 'Pharma@123',
  store: 'Store@123',
};
export const MAIL = '@moonloom-mart.example';
export const DEMO_MAIL = '@moonloom-demo.example';

export function makeClient(base) {
  const appToken = async () =>
    (
      await (
        await fetch(`${base}/api/app-token`, { method: 'POST', headers: { origin: base } })
      ).json()
    ).token;
  const headers = async (token, extra = {}) => ({
    origin: base,
    'x-app-token': await appToken(),
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...extra,
  });
  const read = async (put) => {
    let json = null;
    try {
      json = await put.json();
    } catch {
      /* empty body */
    }
    return { status: put.status, ok: put.status < 300, json };
  };
  const call = async (method, path, body, token) =>
    read(
      await fetch(`${base}/api${path}`, {
        method,
        headers: await headers(token, { 'content-type': 'application/json' }),
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
  const upload = async (path, fields, file, token) => {
    const item = new FormData();
    item.append('file', new Blob([file], { type: 'image/png' }), 'prescription.png');
    for (const [key, value] of Object.entries(fields)) item.append(key, value);
    return read(
      await fetch(`${base}/api${path}`, {
        method: 'POST',
        headers: await headers(token),
        body: item,
      }),
    );
  };
  const login = async (email, password) => {
    const response = await call('POST', '/auth/login', { email, password });
    return response.ok ? response.json.token : null;
  };
  // a function that calls the API as one signed-in person
  const as = (token) => (method, path, body) => call(method, path, body, token);
  return { call, upload, login, as };
}

export const samplePrescription = () =>
  readFileSync(new URL('./prescription.png', import.meta.url));

// Throw with the server's own message when a call failed, so a step shows what went wrong.
export function must(response, what) {
  if (!response.ok)
    throw new Error(
      `${what}: ${response.status} ${response.json?.error || JSON.stringify(response.json)}`,
    );
  return response.json;
}

// ---- the report ------------------------------------------------------------------------------------------------------------------
export function makeReport() {
  const out = { done: 0, failed: 0, skipped: 0 };
  return {
    out,
    heading: (text) => console.log(`\n▸ ${text}`),
    async step(name, fn) {
      try {
        const note = await fn();
        out.done += 1;
        console.log(`  ✓ ${name}${note ? `  (${note})` : ''}`);
      } catch (error) {
        out.failed += 1;
        console.log(`  ✗ ${name}\n      ${String(error.message).split('\n')[0]}`);
      }
    },
    skip(why) {
      out.skipped += 1;
      console.log(`  - skipped: ${why}`);
    },
  };
}

export const day = (number) => new Date(Date.now() + number * 86400000).toISOString().slice(0, 10);
export const rand = (number) => Math.floor(Math.random() * number);
export const uid = () =>
  `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
