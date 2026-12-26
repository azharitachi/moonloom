// The front door of the online eStore Operations Console.
//   1. Nobody gets in without the password AND a 6-digit code emailed to the operator.
//   2. After that, every request is passed to the console running in a Cloudflare container.
//   3. The container keeps its records (stores list, settings, invoices, partners) in a private D1 database through this Worker.
import { Container, ContainerProxy, getContainer } from '@cloudflare/containers';
import { DurableObject } from 'cloudflare:workers';
import { dbHandler } from './db-handler.js';
export { ContainerProxy };

const enc = new TextEncoder();
const SESSION_MINUTES = 30; // signed out after 30 minutes without a request; every request while signed in starts the 30 minutes again
const CODE_MINUTES = 10;

// ---- the container --------------------------------------------------------------------------------------------------------
export class ConsoleContainer extends Container {
  defaultPort = 4780;
  sleepAfter = '45m'; // long enough for a publish to finish while the page is closed
  enableInternet = true;
  constructor(ctx, env) {
    super(ctx, env);
    // The Cloudflare token is optional here: the console reads it from its own saved settings (Setup page).
    this.envVars = Object.fromEntries(Object.entries({
      MOONLOOM_CLOUD: '1', GATE_SECRET: env.GATE_SECRET, WRANGLER_SEND_METRICS: 'false',
      CLOUDFLARE_API_TOKEN: env.CF_API_TOKEN, CLOUDFLARE_ACCOUNT_ID: env.CF_ACCOUNT_ID,
    }).filter(([, v]) => v));
  }
}
// The container reaches its database by calling http://db.worker (runs here, outside the container, with the D1 binding).
// Only a few fixed operations are allowed, never free-form SQL. http://state.worker is the old R2 archive, read once to move it over.
ConsoleContainer.outboundByHost = {
  'db.worker': (request, env) => dbHandler(request, env),
  'state.worker': async (request, env) => {
    if (request.method === 'GET') {
      const o = await env.STATE.get('state.tgz');
      return o ? new Response(o.body, { headers: { 'content-type': 'application/gzip' } }) : new Response('none', { status: 404 });
    }
    if (request.method === 'PUT') {
      const buf = await request.arrayBuffer();
      if (buf.byteLength > 40 * 1024 * 1024) return new Response('too big', { status: 413 });
      await env.STATE.put('state.tgz', buf);
      return new Response('ok');
    }
    return new Response('no', { status: 405 });
  },
};

// ---- login state: codes and wrong-guess counters (one Durable Object, so it is the same everywhere) --------------------------------
export class Gate extends DurableObject {
  async #fails(key) { const now = Date.now(); const list = ((await this.ctx.storage.get(key)) || []).filter((t) => now - t < 15 * 60000); return list; }
  async locked(ip) {
    const per = await this.#fails('ip:' + ip); const all = await this.#fails('all');
    return per.length >= 6 || all.length >= 40;
  }
  async fail(ip) {
    for (const k of ['ip:' + ip, 'all']) { const l = await this.#fails(k); l.push(Date.now()); await this.ctx.storage.put(k, l); }
  }
  // Each code is kept under its own id, so two people signing in or signing up at the same moment do not overwrite each other.
  async issue(email, extra = {}) {
    // Values above the largest multiple of a million are thrown away, so every six-digit code is equally likely.
    let draw;
    do draw = crypto.getRandomValues(new Uint32Array(1))[0];
    while (draw >= 4294000000);
    const code = String(draw % 1000000).padStart(6, '0');
    const id = crypto.randomUUID();
    const now = Date.now();
    for (const [key, old] of await this.ctx.storage.list({ prefix: 'code:' })) if (now > old.exp) await this.ctx.storage.delete(key);
    await this.ctx.storage.put('code:' + id, { id, hash: await sha(id + code), exp: now + CODE_MINUTES * 60000, tries: 0, email, extra });
    return { id, code };
  }
  async check(id, code) {
    const key = 'code:' + id;
    const c = await this.ctx.storage.get(key);
    if (!c || Date.now() > c.exp) return { result: 'expired' };
    if (c.tries >= 5) { await this.ctx.storage.delete(key); return { result: 'expired' }; }
    if (!eq(c.hash, await sha(id + String(code).replace(/\s/g, '')))) { c.tries++; await this.ctx.storage.put(key, c); return { result: 'wrong' }; }
    await this.ctx.storage.delete(key);
    return { result: 'ok', email: c.email, extra: c.extra };
  }
  // A loose backstop behind the bot check: one network making a great many accounts in a day (people on a shared connection are fine).
  async mayJoin(ip) {
    const now = Date.now();
    const per = ((await this.ctx.storage.get('join:' + ip)) || []).filter((t) => now - t < 86400000);
    if (per.length >= 20) return false;
    per.push(now);
    await this.ctx.storage.put('join:' + ip, per);
    return true;
  }
  async clearFails(ip) { await this.ctx.storage.delete('ip:' + ip); }
}

// ---- helpers ------------------------------------------------------------------------------------------------------------------
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const eq = (a, b) => { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; };
const hmac = async (secret, msg) => {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
};
// password stored as pbkdf2$<iterations>$<salt hex>$<hash hex>
export async function checkPassword(stored, password) {
  const [kind, it, salt, want] = String(stored).split('$');
  if (kind !== 'pbkdf2' || !salt) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(salt.match(/../g).map((h) => parseInt(h, 16))), iterations: Number(it) }, key, 256);
  return eq(hex(bits), want);
}
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
const cookieOf = (req, name) => (req.headers.get('cookie') || '').split(/;\s*/).map((c) => c.split('=')).find((c) => c[0] === name)?.[1] || '';
const secure = (extra = '') => `HttpOnly; Secure; SameSite=Strict; Path=/${extra}`;

// Who may sign in: the owner (set when the console was put online), then partners added with node scripts/cloud-console-admins.mjs (table "admins").
let adminCache = { at: 0, list: null };
async function admins(env) {
  if (adminCache.list && Date.now() - adminCache.at < 10000) return adminCache.list; // a removed partner is out within 10 seconds
  const list = [{ email: env.ADMIN_EMAIL.toLowerCase(), hash: env.PASSWORD_HASH, role: 'owner' }];
  try {
    let results;
    try { results = (await env.DB.prepare('SELECT email, hash, role, must_change FROM admins').all()).results; }
    catch {
      try { results = (await env.DB.prepare('SELECT email, hash, role FROM admins').all()).results; } // before the must-change update
      catch { results = (await env.DB.prepare('SELECT email, hash FROM admins').all()).results; } // before the roles update: everyone is an admin
    }
    for (const a of results) {
      const email = String(a.email || '').toLowerCase();
      if (email && a.hash && !list.some((x) => x.email === email)) list.push({ email, hash: a.hash, role: a.role === 'manager' ? 'manager' : 'admin', mustChange: !!a.must_change });
    }
  } catch { /* a missing or broken list leaves just the owner */ }
  try {
    for (const m of (await env.DB.prepare('SELECT email, hash FROM members').all()).results) {
      const email = String(m.email || '').toLowerCase();
      if (email && m.hash && !list.some((x) => x.email === email)) list.push({ email, hash: m.hash, role: 'member' });
    }
  } catch { /* the members table is not there yet */ }
  adminCache = { at: Date.now(), list };
  return list;
}
const b64 = (s) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => { try { return atob(s.replace(/-/g, '+').replace(/_/g, '/')); } catch { return ''; } };
// the cookie names who signed in, so removing a partner signs them out at their next click. Returns { email, role, mustChange, hash }, or null.
// The role is read from the list every time, never from the cookie, so a changed role applies at once. The cookie is also tied to the
// current password: changing the password signs the person out everywhere else.
const sessionSig = (env, exp, email, hash) => hmac(env.SESSION_SECRET, `session:${exp}:${email}:${String(hash).slice(-16)}`);
async function sessionCookie(env, user) {
  const exp = String(Date.now() + SESSION_MINUTES * 60000);
  return `mc_session=${exp}.${b64(user.email)}.${await sessionSig(env, exp, user.email, user.hash)}; Max-Age=${SESSION_MINUTES * 60}; ${secure()}`;
}
async function signedIn(req, env) {
  const [exp, who, sig] = cookieOf(req, 'mc_session').split('.');
  if (!exp || !who || !sig || Number(exp) < Date.now()) return null;
  const email = unb64(who);
  const a = (await admins(env)).find((x) => eq(x.email, email));
  if (!a || !eq(sig, await sessionSig(env, exp, email, a.hash))) return null;
  return { email: a.email, role: a.role, mustChange: !!a.mustChange, hash: a.hash, exp: Number(exp) };
}
async function newHash(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return `pbkdf2$100000$${hex(salt)}$${hex(bits)}`;
}
async function sendCode(env, to, code) {
  const res = await fetch(env.RESEND_URL || 'https://api.resend.com/emails', {
    method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: `Your eStore Operations Console code: ${code}`, text: `Your sign-in code is ${code}\n\nIt works for ${CODE_MINUTES} minutes. If you did not just try to sign in to your eStore Operations Console, someone knows your password: change it by running node scripts/cloud-console-sync.mjs again.`, html: `<p>Your sign-in code is</p><p style="font-size:28px;letter-spacing:6px;font-family:monospace"><b>${code}</b></p><p>It works for ${CODE_MINUTES} minutes. If you did not just try to sign in, someone knows your password: change it by running <code>node scripts/cloud-console-sync.mjs</code> again.</p>` }),
  });
  if (!res.ok) throw new Error(`The email service refused the message (${res.status}). ${(await res.text()).slice(0, 160)}`);
}

// ---- the sign-in page -------------------------------------------------------------------------------------------------------------
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>eStore Operations Console · Sign in</title>
<style>
:root{color-scheme:light dark;--bg:#14163A;--card:#fff;--ink:#1B1E4B;--mut:#6A6E96;--acc:#4B4FD6;--bad:#B3261E}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;color:var(--ink)}
main{background:var(--card);width:min(380px,92vw);padding:28px;border-radius:14px}
h1{font-size:20px;margin:0 0 4px}p{margin:0 0 18px;color:var(--mut)}
label{display:block;font-weight:600;font-size:13px;margin:12px 0 4px}
input{width:100%;padding:11px 12px;border:1px solid #C9CBE3;border-radius:8px;font:inherit}input:focus{outline:2px solid var(--acc);outline-offset:1px}
#code{letter-spacing:8px;font-size:22px;text-align:center;font-family:ui-monospace,monospace}
button{margin-top:18px;width:100%;padding:11px;border:0;border-radius:8px;background:var(--acc);color:#fff;font:inherit;font-weight:600;cursor:pointer}button:disabled{opacity:.6}
.err{color:var(--bad);min-height:20px;margin-top:12px;font-size:14px}.link{background:none;color:var(--acc);margin-top:8px;font-weight:500}
</style><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script></head><body><main>
<h1>eStore Operations Console</h1><p id="sub">Sign in to manage your stores.</p>
<form id="f1"><label for="em">Email</label><input id="em" type="email" autocomplete="username" required autofocus>
<label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" required><button id="b1">Continue</button></form>
<form id="f2" hidden><label for="code">6-digit code from your email</label><input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required><button id="b2">Sign in</button><button type="button" class="link" id="back">Start again</button></form>
<form id="f3" hidden><label for="em3">Email</label><input id="em3" type="email" autocomplete="username" required>
<label for="pw3">Choose a password (10 or more characters)</label><input id="pw3" type="password" autocomplete="new-password" minlength="10" required>
<div style="position:absolute;left:-9999px" aria-hidden="true"><label for="site">Leave this empty</label><input id="site" tabindex="-1" autocomplete="off"></div>
<div class="cf-turnstile" data-sitekey="__SITEKEY__" style="margin-top:14px"></div><button id="b3">Create free account</button></form>
<button type="button" class="link" id="tog" __HIDE_SIGNUP__>New here? Create a free account</button>
<div class="err" id="err" role="alert"></div></main>
<script>
const $=(i)=>document.getElementById(i);let token='';let joining=false;let shown=0;
const post=async(p,b)=>{const r=await fetch(p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Something went wrong.');return d};
$('f1').onsubmit=async(e)=>{e.preventDefault();$('err').textContent='';$('b1').disabled=true;try{const d=await post('/_auth/login',{email:$('em').value,password:$('pw').value});token=d.token;$('f1').hidden=true;$('f2').hidden=false;$('sub').textContent='We emailed a code to '+d.sentTo+'.';$('code').focus()}catch(x){$('err').textContent=x.message}$('b1').disabled=false};
$('tog').onclick=()=>{joining=!joining;shown=Date.now();$('f1').hidden=joining;$('f3').hidden=!joining;$('err').textContent='';$('sub').textContent=joining?'Make a free store. One account, one store.':'Sign in to manage your stores.';$('tog').textContent=joining?'I already have an account':'New here? Create a free account'};
if(location.hash==='#signup'){if($('tog').hidden)$('err').textContent='Creating new accounts is not open at the moment. Please try again later.';else $('tog').click()}
$('f3').onsubmit=async(e)=>{e.preventDefault();$('err').textContent='';$('b3').disabled=true;try{const d=await post('/_auth/signup',{email:$('em3').value,password:$('pw3').value,website:$('site').value,ms:Date.now()-shown,turnstile:(document.querySelector('[name=cf-turnstile-response]')||{}).value||''});token=d.token;$('f3').hidden=true;$('tog').hidden=true;$('f2').hidden=false;$('sub').textContent='We emailed a code to '+d.sentTo+'.';$('code').focus()}catch(x){$('err').textContent=x.message}$('b3').disabled=false};
$('f2').onsubmit=async(e)=>{e.preventDefault();$('err').textContent='';$('b2').disabled=true;try{await post(joining?'/_auth/signup-verify':'/_auth/verify',{token,code:$('code').value});location.reload()}catch(x){$('err').textContent=x.message;if(/start again/i.test(x.message))$('back').click()}$('b2').disabled=false};
$('back').onclick=()=>{$('f2').hidden=true;$('tog').hidden=false;$('f1').hidden=joining;$('f3').hidden=!joining;$('pw').value='';$('pw3').value='';$('code').value='';$('sub').textContent=joining?'Make a free store. One account, one store.':'Sign in to manage your stores.'};
</script></body></html>`;
const CHANGE_PAGE = PAGE.replace('Sign in</title>', 'Choose a new password</title>').replace(/<h1>[\s\S]*<\/script>/, () => `<h1>Choose your password</h1><p id="sub">Your password was set for you. Choose your own to continue. Use at least 12 characters.</p>
<form id="f1"><label for="cur">Password you were given</label><input id="cur" type="password" autocomplete="current-password" required autofocus>
<label for="n1">New password</label><input id="n1" type="password" autocomplete="new-password" minlength="12" required>
<label for="n2">New password again</label><input id="n2" type="password" autocomplete="new-password" minlength="12" required><button id="b1">Save and continue</button><button type="button" class="link" id="out">Sign out</button></form>
<div class="err" id="err" role="alert"></div></main>
<script>
const $=(i)=>document.getElementById(i);
$('f1').onsubmit=async(e)=>{e.preventDefault();$('err').textContent='';if($('n1').value!==$('n2').value){$('err').textContent='The two new passwords are not the same.';return}$('b1').disabled=true;try{const r=await fetch('/_auth/change-password',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({current:$('cur').value,next:$('n1').value})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Something went wrong.');location.reload()}catch(x){$('err').textContent=x.message}$('b1').disabled=false};
$('out').onclick=async()=>{await fetch('/_auth/logout',{method:'POST'});location.reload()};
</script>`);
// Cloudflare Turnstile: the page sends the token its widget made; it is checked here, with the network address it came from.
async function botCheck(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return { ok: false, why: 'not set up' };
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: String(token || ''), remoteip: ip }),
    });
    const out = await res.json();
    return out.success ? { ok: true } : { ok: false, why: (out['error-codes'] || ['failed']).join(',') };
  } catch { return { ok: false, why: 'unreachable' }; }
}
// What each sign-up try looked like, kept so the owner can tell bots from people (the newest 5000 are kept).
async function logAttempt(env, req, ip, email, verdict, detail = '') {
  try {
    await env.DB.prepare('INSERT INTO signup_attempts (id, at, email, ip, country, network, agent, verdict, detail) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)')
      .bind(crypto.randomUUID(), new Date().toISOString(), String(email).slice(0, 200), ip, String(req.cf?.country || req.headers.get('cf-ipcountry') || ''), `${req.cf?.asn || ''} ${req.cf?.asOrganization || ''}`.trim().slice(0, 120), String(req.headers.get('user-agent') || '').slice(0, 200), verdict, String(detail).slice(0, 200)).run();
    if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM signup_attempts WHERE id NOT IN (SELECT id FROM signup_attempts ORDER BY at DESC LIMIT 5000)').run();
  } catch { /* the log is a help, never a reason to stop someone */ }
}
// The sign-in page, with the bot check's public key put in. Without the keys the sign-up button is not shown at all.
const loginPage = (env) => PAGE.replace('__SITEKEY__', env.TURNSTILE_SITE_KEY || '').replace('__HIDE_SIGNUP__', env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET && env.SELF_SIGNUP !== 'off' ? '' : 'hidden');
const maskEmail = (e) => e.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => a + '•'.repeat(Math.min(b.length, 6)) + c);

// ---- the Worker --------------------------------------------------------------------------------------------------------------------
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const ip = req.headers.get('cf-connecting-ip') || 'unknown';
    const gate = env.GATE.get(env.GATE.idFromName('gate'));

    if (url.pathname.startsWith('/_auth/')) {
      if (req.method !== 'POST') return json({ error: 'Not found.' }, 404);
      const origin = req.headers.get('origin');
      if (origin && origin !== url.origin) return json({ error: 'Not allowed.' }, 403);
      if (url.pathname === '/_auth/logout') return json({ ok: true }, 200, { 'set-cookie': `mc_session=; Max-Age=0; ${secure()}` });
      const body = await req.json().catch(() => ({}));

      if (url.pathname === '/_auth/login') {
        if (await gate.locked(ip)) return json({ error: 'Too many tries. Wait 15 minutes and try again.' }, 429);
        const all = await admins(env);
        const asked = String(body.email || '').trim().toLowerCase();
        const who = all.find((a) => eq(a.email, asked));
        const passOk = await checkPassword((who || all[0]).hash, String(body.password || '')); // always checked, so timing does not reveal the email
        if (!who || !passOk) { await gate.fail(ip); return json({ error: 'The email or password is not right.' }, 401); }
        const { id, code } = await gate.issue(who.email);
        try { await sendCode(env, who.email, code); } catch (e) { return json({ error: e.message }, 502); }
        return json({ token: id, sentTo: maskEmail(who.email) });
      }
      if (url.pathname === '/_auth/verify') {
        if (await gate.locked(ip)) return json({ error: 'Too many tries. Wait 15 minutes and try again.' }, 429);
        const { result: r, email } = await gate.check(String(body.token || ''), String(body.code || ''));
        if (r === 'expired') return json({ error: 'That code expired. Please start again.' }, 401);
        if (r !== 'ok') { await gate.fail(ip); return json({ error: 'That code is not right.' }, 401); }
        await gate.clearFails(ip);
        const who = (await admins(env)).find((a) => eq(a.email, email));
        return json({ ok: true }, 200, { 'set-cookie': await sessionCookie(env, who) });
      }
      if (url.pathname === '/_auth/signup') {
        if (env.SELF_SIGNUP === 'off' || !env.TURNSTILE_SECRET) return json({ error: 'New accounts are not open right now.' }, 403);
        if (await gate.locked(ip)) return json({ error: 'Too many tries. Wait 15 minutes and try again.' }, 429);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        // things a person never does: fill a field they cannot see, or finish the form in under a second and a half
        if (body.website) { await logAttempt(env, req, ip, email, 'bot', 'hidden field filled'); return json({ error: 'That did not work. Please try again.' }, 400); }
        if (!(Number(body.ms) >= 1500)) { await logAttempt(env, req, ip, email, 'bot', `form sent in ${Number(body.ms) || 0} ms`); return json({ error: 'That was too quick. Please try again.' }, 400); }
        const check = await botCheck(env, body.turnstile, ip);
        if (!check.ok) { await logAttempt(env, req, ip, email, 'bot', `bot check: ${check.why}`); return json({ error: 'We could not confirm you are a person. Please reload the page and try again.' }, 400); }
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return json({ error: 'That email does not look right.' }, 400);
        if (password.length < 10 || password.length > 200) return json({ error: 'Choose a password of at least 10 characters.' }, 400);
        if ((await admins(env)).some((a) => eq(a.email, email))) { await logAttempt(env, req, ip, email, 'exists'); return json({ error: 'There is already an account with that email. Sign in instead.' }, 409); }
        if (!(await gate.mayJoin(ip))) { await logAttempt(env, req, ip, email, 'busy', 'too many from one network today'); return json({ error: 'Too many accounts were made from this network today. Please try again tomorrow.' }, 429); }
        const { id, code } = await gate.issue(email, { hash: await newHash(password) });
        try { await sendCode(env, email, code); } catch (e) { await logAttempt(env, req, ip, email, 'mail_failed', e.message); return json({ error: e.message }, 502); }
        await logAttempt(env, req, ip, email, 'code_sent');
        return json({ token: id, sentTo: maskEmail(email) });
      }
      if (url.pathname === '/_auth/signups') {
        const me = await signedIn(req, env);
        if (!me || (me.role !== 'owner' && me.role !== 'admin')) return json({ error: 'Not allowed.' }, 403);
        const rows = (await env.DB.prepare('SELECT at, email, ip, country, network, agent, verdict, detail FROM signup_attempts ORDER BY at DESC LIMIT 300').all()).results;
        return json({ attempts: rows, on: !!env.TURNSTILE_SECRET && env.SELF_SIGNUP !== 'off' });
      }
      if (url.pathname === '/_auth/signup-verify') {
        if (await gate.locked(ip)) return json({ error: 'Too many tries. Wait 15 minutes and try again.' }, 429);
        const { result: r, email, extra } = await gate.check(String(body.token || ''), String(body.code || ''));
        if (r === 'expired') return json({ error: 'That code expired. Please start again.' }, 401);
        if (r !== 'ok' || !extra?.hash) { await gate.fail(ip); return json({ error: 'That code is not right.' }, 401); }
        await gate.clearFails(ip);
        try { await env.DB.prepare('INSERT OR IGNORE INTO members (email, hash, created) VALUES (?1, ?2, ?3)').bind(email, extra.hash, new Date().toISOString()).run(); }
        catch { return json({ error: 'Accounts cannot be made right now. Please contact support.' }, 503); }
        adminCache = { at: 0, list: null };
        await logAttempt(env, req, ip, email, 'joined');
        return json({ ok: true }, 200, { 'set-cookie': await sessionCookie(env, { email, hash: extra.hash }) });
      }
      if (url.pathname === '/_auth/change-password') {
        const me = await signedIn(req, env);
        if (!me) return json({ error: 'Your session ended. Reload the page to sign in again.' }, 401);
        if (me.role === 'owner') return json({ error: 'The owner password is changed by running node scripts/cloud-console-sync.mjs again on your computer.' }, 400);
        if (await gate.locked(ip)) return json({ error: 'Too many tries. Wait 15 minutes and try again.' }, 429);
        if (!(await checkPassword(me.hash, String(body.current || '')))) { await gate.fail(ip); return json({ error: 'The current password is not right.' }, 401); }
        const next = String(body.next || '');
        if (next.length < 12) return json({ error: 'The new password needs at least 12 characters.' }, 400);
        if (next.length > 200) return json({ error: 'The new password is too long.' }, 400);
        if (next === String(body.current)) return json({ error: 'Choose a password you have not used before.' }, 400);
        const hash = await newHash(next);
        try { await env.DB.prepare('UPDATE admins SET hash = ?2, must_change = 0 WHERE email = ?1').bind(me.email, hash).run(); }
        catch { await env.DB.prepare('UPDATE admins SET hash = ?2 WHERE email = ?1').bind(me.email, hash).run(); }
        adminCache = { at: 0, list: null };
        return json({ ok: true }, 200, { 'set-cookie': await sessionCookie(env, { email: me.email, hash }) });
      }
      return json({ error: 'Not found.' }, 404);
    }

    // The signing link in an email: opened by people who are not signed in. Only the exact shape of a link gets through (64 random
    // letters); the Console itself checks the link, and the page can only read and sign that one document.
    if (/^\/sign(-api)?\/[a-f0-9]{64}$/.test(url.pathname)) {
      if (req.method !== 'GET' && req.method !== 'POST') return json({ error: 'Not allowed.' }, 405);
      if (req.method === 'POST' && req.headers.get('origin') !== url.origin) return json({ error: 'Not allowed.' }, 403);
      const open = new Headers(req.headers);
      for (const h of ['cookie', 'x-forwarded-for', 'x-console-user', 'x-console-role', 'x-console-ip', 'x-console-origin']) open.delete(h);
      open.set('x-console-key', env.GATE_SECRET);
      open.set('x-console-ip', ip);
      return getContainer(env.CONSOLE, 'main').fetch(new Request(req, { headers: open }));
    }

    const user = await signedIn(req, env);
    if (!user) {
      if (url.pathname.startsWith('/api/')) return json({ error: 'Your session ended. Reload the page to sign in again.' }, 401);
      return new Response(loginPage(env), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' } });
    }
    // just added, or password just reset: nothing opens until they choose their own password
    if (user.mustChange) {
      if (url.pathname.startsWith('/api/')) return json({ error: 'Choose a new password first. Reload the page.', code: 'password_change_required' }, 403);
      return new Response(CHANGE_PAGE, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' } });
    }
    // signed in: the same Origin rule for anything that changes data, then hand over to the console
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.headers.get('origin');
      if (!origin || origin !== url.origin) return json({ error: 'Not allowed.' }, 403);
    }
    const headers = new Headers(req.headers);
    headers.set('x-console-key', env.GATE_SECRET);
    for (const h of ['cookie', 'origin', 'cf-connecting-ip', 'x-forwarded-for', 'x-console-user', 'x-console-role', 'x-console-ip', 'x-console-origin']) headers.delete(h);
    headers.set('x-console-origin', url.origin); // where signing links should point
    headers.set('x-console-user', user.email); // who is signed in, and what they may do (set here, never taken from the browser)
    headers.set('x-console-role', user.role);
    headers.set('x-console-ip', ip);
    // the 30 minutes start again with every request (renewed at most once a minute)
    const renew = user.exp - Date.now() < (SESSION_MINUTES - 1) * 60000 ? await sessionCookie(env, user) : '';
    let res;
    try {
      res = await getContainer(env.CONSOLE, 'main').fetch(new Request(req, { headers }));
    } catch {
      return json({ error: 'The console is not answering. Wait a moment and try again.' }, 502, renew ? { 'set-cookie': renew } : {});
    }
    const out = new Response(res.body, res);
    if (renew) out.headers.append('set-cookie', renew);
    out.headers.set('x-frame-options', 'DENY'); out.headers.set('referrer-policy', 'no-referrer'); out.headers.set('cache-control', 'no-store');
    return out;
  },
};
