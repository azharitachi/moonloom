// Talks to FBR (or to the built-in mock). Nothing here touches the shop's database except the mock, which looks up earlier invoices.
import { gateway } from './mock.js';
import { GATEWAY } from './rules.js';

export class Unreachable extends Error {}

const PATHS = {
  post: (mode) => `/di_data/v1/di/postinvoicedata${mode === 'production' ? '' : '_sb'}`,
  validate: (mode) => `/di_data/v1/di/validateinvoicedata${mode === 'production' ? '' : '_sb'}`,
};
const REF = {
  provinces: '/pdi/v1/provinces',
  saletypes: '/pdi/v1/transtypecode',
  uom: '/pdi/v1/uom',
  hs: '/pdi/v1/itemdesccode',
  rates: '/pdi/v2/SaleTypeToRate',
};

// ctx: { db, env, mode, token, mockDown }.  kind: post | validate | ref/<name>.  Returns { status, json }.
export async function call(ctx, kind, { body, query, timeoutMs = 10000 } = {}) {
  if (ctx.mode === 'mock') {
    try {
      return await gateway(ctx.db, {
        path: kind,
        token: ctx.token,
        body,
        query,
        down: ctx.mockDown,
      });
    } catch (error) {
      throw new Unreachable(error.message);
    }
  }
  const base = String(ctx.env?.FBR_BASE_URL || GATEWAY).replace(/\/$/, '');
  const isRef = kind.startsWith('ref/');
  const path = isRef ? REF[kind.slice(4)] : PATHS[kind]?.(ctx.mode);
  if (!path) throw new Error(`Unknown FBR call: ${kind}`);
  const url = new URL(base + path);
  for (const [key, value] of Object.entries(query || {}))
    if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: isRef ? 'GET' : 'POST',
      headers: {
        Authorization: `Bearer ${ctx.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: isRef ? undefined : JSON.stringify(body),
      signal: ctl.signal,
    });
    const raw = await res.text();
    let json = null;
    try {
      json = raw ? JSON.parse(raw) : null;
    } catch {
      json = { message: raw.slice(0, 300) };
    }
    return { status: res.status, json };
  } catch (error) {
    throw new Unreachable(
      error.name === 'AbortError'
        ? 'FBR did not answer in time'
        : error.message || 'FBR could not be reached',
    );
  } finally {
    clearTimeout(timer);
  }
}

// What FBR said about an invoice, in one shape: { ok, number, date, code, message }.
export function verdict(res) {
  const innerIndex = res.json || {};
  const { validationResponse } = innerIndex;
  if (res.status === 401 || res.status === 403)
    return {
      ok: false,
      auth: true,
      code: String(res.status),
      message:
        'FBR did not accept the token. Check that it is the right one for this environment and has not expired.',
    };
  if (res.status >= 500)
    return {
      ok: false,
      retry: true,
      code: String(res.status),
      message: 'FBR had a problem on its side.',
    };
  if (!validationResponse) {
    return {
      ok: false,
      code: String(res.status),
      message: String(
        innerIndex.message ||
          innerIndex.error ||
          `FBR answered with an unexpected reply (HTTP ${res.status}).`,
      ).slice(0, 300),
    };
  }
  const bad = (validationResponse.invoiceStatuses || []).find(
    (invoiceStatus) => invoiceStatus.statusCode !== '00',
  );
  if (validationResponse.statusCode === '00' && !bad)
    return { ok: true, number: innerIndex.invoiceNumber || null, date: innerIndex.dated || null };
  const code = bad?.errorCode || validationResponse.errorCode || '';
  const msg = bad?.error || validationResponse.error || 'FBR did not accept this invoice.';
  return {
    ok: false,
    code: String(code || ''),
    message: `${bad ? `Item ${bad.itemSNo}: ` : ''}${msg}`.slice(0, 300),
  };
}
