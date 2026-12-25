// Sends a request to the authority (or to the practice one) and returns { status, json }. Network trouble becomes Unreachable.
import { handle } from './mock.js';
import { forCode } from './registry.js';

export class Unreachable extends Error {}

// ctx: { db, env, mode, creds, mockDown }
export async function send(ctx, code, built, timeoutMs = 10000) {
  const currentForCode = forCode(code);
  if (!currentForCode) throw new Error(`No authority called ${code}`);
  if (ctx.mode === 'mock') {
    if (ctx.mockDown)
      throw new Unreachable('The practice authority is switched to "not reachable"');
    const seen = async (usin) =>
      !!(await ctx.db.first(
        "SELECT 1 AS x FROM authority_invoices WHERE usin = ? AND status = 'posted'",
        [usin],
      ));
    return handle(
      code,
      built.kind,
      { headers: currentForCode.headers(ctx.creds), body: built.body },
      seen,
    );
  }
  const over = String(ctx.env?.AUTHORITY_BASE_URL || '').replace(/\/$/, '');
  const url = over ? `${over}/${code}/${built.kind}` : currentForCode.url(ctx.mode, built.kind);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...currentForCode.headers(ctx.creds),
      },
      body: JSON.stringify(built.body),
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
        ? 'The authority did not answer in time'
        : error.message || 'The authority could not be reached',
    );
  } finally {
    clearTimeout(timer);
  }
}
