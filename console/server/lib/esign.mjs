// Signing by email. Agreements and contracts are legal documents, so nobody signs inside the Console. Instead:
//   1. we email the signer the full document and a link that works once, for 7 days
//   2. the link opens a plain page (no Console sign-in) that shows the document; the signer types their full name and confirms
//   3. the signature is recorded with the email address the link was sent to, the time, the address and browser they used
//      and the fingerprint of the exact text, and a signed copy is emailed to the signer and to us
// Only a fingerprint of the link is kept (like a password), so a copy of the database cannot be used to sign.
import { createHash, randomBytes } from 'node:crypto';
import * as db from '../../../scripts/lib/db.mjs';
import { listCustomers } from '../../../scripts/lib/customers.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import * as td from './teamdata.mjs';
import * as ct from './contracts.mjs';
import * as bill from './invoices.mjs';

const KIND = 'esign';
const VALID_DAYS = 7;
const DAY = 24 * 3600 * 1000;
export const RESEND_HOURS = 6;
export const KINDS = ['agreement', 'contract', 'handover'];

const fingerprint = (token) => createHash('sha256').update(token).digest('hex');
const newToken = () => randomBytes(32).toString('hex');
export const looksLikeToken = (text) => /^[a-f0-9]{64}$/.test(text);
const escape = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char],
  );

// Where signers open the link. The online Console knows its own address; a Console on one computer is not
// reachable from the signer's computer, so it cannot offer email signing unless CONSOLE_PUBLIC_URL points to it.
export function publicOrigin(actorOrigin = '') {
  const address = String(process.env.CONSOLE_PUBLIC_URL || actorOrigin || '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(address))
    throw new UserError(
      'Signing by email needs the online Console, because the signer opens the link on their own computer. Set it up under Setup, or set CONSOLE_PUBLIC_URL to the address people can reach.',
    );
  return address;
}

// ---- the document a link is about ------------------------------------------------------------------------------------------------
// What is being signed right now, who signs it and how to record the signature. Throws a plain message when it cannot be signed.
async function subject({ kind, slug = '', email }) {
  if (kind === 'agreement') {
    const agreement = td.agreement();
    const member = (await td.members()).find((item) => item.email === email);
    if (member?.role !== 'manager') throw new UserError('Only sales partners sign this agreement.');
    if (td.hasAccepted(email)) throw new UserError('This agreement is already signed.');
    return {
      title: agreement.title,
      text: agreement.text,
      hash: agreement.hash,
      stamp: `${agreement.hash}:${agreement.version}`,
      store: '',
      roster: () => null, // one person signs the agreement: there is nobody else to list
      sign: (who) =>
        td.sign({
          email,
          name: who.name,
          accept: true,
          ip: who.ip,
          agent: who.agent,
          via: 'email',
        }),
    };
  }
  const contract = ct.get(slug);
  const approvers = await td.signers();
  if (
    !contract ||
    !(listCustomers().some((item) => item.slug === slug) || db.get('setup_wait', slug))
  )
    throw new UserError('There is no contract for this store.');
  if (kind === 'contract') {
    if (!ct.progress(contract, approvers).waitingFor.includes(email))
      throw new UserError('This person is not waiting to sign this contract.');
    return {
      title: `Contract: ${contract.store}`,
      text: ct.document(contract, approvers),
      hash: contract.hash,
      stamp: `${contract.hash}:${contract.createdAt}`,
      store: contract.store,
      roster: () => rosterOf(ct.get(slug), td.signers, ct.progress, (item) => item.signatures),
      sign: (who) =>
        ct.save(
          ct.sign(contract, approvers, {
            email,
            name: who.name,
            ip: who.ip,
            agent: who.agent,
            via: 'email',
          }),
        ),
    };
  }
  if (!contract.handover) throw new UserError('There is no handover waiting for this store.');
  if (!ct.handoverProgress(contract, approvers).waitingFor.includes(email))
    throw new UserError('This person is not waiting to sign this handover.');
  return {
    title: `Change of sales partner: ${contract.store}`,
    text: `${contract.handover.text}\n\n${'-'.repeat(40)}\n\n${ct.document(contract, approvers)}`,
    hash: contract.handover.hash,
    stamp: `${contract.handover.hash}:${contract.handover.id}`,
    store: contract.store,
    roster: () =>
      rosterOf(ct.get(slug), td.signers, ct.handoverProgress, (item) => item.handover.signatures),
    sign: (who) =>
      ct.save(
        ct.signHandover(contract, approvers, {
          email,
          name: who.name,
          ip: who.ip,
          agent: who.agent,
          via: 'email',
        }),
      ),
  };
}

// Who has signed and who has not, read fresh (after a signature is saved). Admin names are not shown to a sales partner,
// the same rule the Console follows.
async function rosterOf(contract, approvers, progressOf, signaturesOf) {
  const need = progressOf(contract, await approvers());
  const done = new Map(signaturesOf(contract).map((signature) => [signature.email, signature]));
  const partnerEmails = new Set(
    (await td.members())
      .filter((member) => member.role === 'manager')
      .map((member) => member.email),
  );
  return need.need.map((email) => ({
    email,
    isPartner: partnerEmails.has(email),
    name: done.get(email)?.name || '',
    at: done.get(email)?.at || '',
  }));
}

// Others can ask to be told when someone has signed (a store waiting for its contract starts then).
const signedListeners = [];
export const onSigned = (listener) => signedListeners.push(listener);

// ---- sending ---------------------------------------------------------------------------------------------------------------------
const records = () => db.all(KIND).map((item) => item.value);
const put = (record) => (db.put(KIND, record.id, record), record);

const mailBody = (item, link, expires) => {
  const intro = `Please review and sign: ${item.title}`;
  const text = [
    intro,
    '',
    `Open this link to read the document again, type your full name and sign. It works once and until ${expires}.`,
    link,
    '',
    'Signing is done only by this link, from this email. If you were not expecting this message, do not open the link: reply to tell us.',
    '',
    '-'.repeat(40),
    '',
    item.text,
  ].join('\n');
  const html = `<div style="font:15px/1.55 Segoe UI,Helvetica,Arial,sans-serif;max-width:640px;margin:0 auto;color:#20244A">
<p><b>${escape(intro)}</b></p>
<p>Open the link below to read the document again, type your full name and sign. It works once and until ${escape(expires)}.</p>
<p><a href="${escape(link)}" style="display:inline-block;padding:12px 22px;border-radius:8px;background:#2B3060;color:#fff;text-decoration:none;font-weight:700">Review and sign</a></p>
<p style="color:#6b6f8e;font-size:13px">Signing is done only by this link, from this email. If you were not expecting this message, do not open the link: reply to tell us.</p>
<hr style="border:none;border-top:1px solid #e6e7f0;margin:22px 0">
<pre style="white-space:pre-wrap;font:14px/1.5 Segoe UI,Helvetica,Arial,sans-serif">${escape(item.text)}</pre></div>`;
  return { text, html };
};

// The sign-in details of a new sales partner, emailed when they sign the agreement. The new password is stored only if the email went.
const loginMail = (base, email, password) => {
  const intro = 'Thank you for signing. Your sign-in details for the eStore Operations Console:';
  const lines = [
    base ? `Address:   ${base}` : '',
    `Email:     ${email}`,
    `Password:  ${password}`,
  ].filter(Boolean);
  const note =
    'Each time you sign in we also email you a code. You choose your own password the first time you sign in. If you had another password before, this one replaces it. If you were not expecting this message, reply to tell us.';
  const text = [intro, '', ...lines, '', note].join('\n');
  const html = `<div style="font:15px/1.55 Segoe UI,Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;color:#20244A">
<p><b>${escape(intro)}</b></p>
<pre style="font:15px/1.6 Consolas,Menlo,monospace;background:#f4f5fb;border-radius:8px;padding:14px 16px;white-space:pre-wrap">${escape(lines.join('\n'))}</pre>
<p style="color:#6b6f8e;font-size:13px">${escape(note)}</p></div>`;
  return { subject: 'Your sign-in to the eStore Operations Console', text, html };
};
async function sendLogin({ email, base }) {
  try {
    const address = String(base || process.env.CONSOLE_PUBLIC_URL || '').replace(/\/+$/, '');
    await td.issueLogin(email, (password) =>
      bill.sendMail({ to: email, ...loginMail(address, email, password) }),
    );
    return { loginEmailedAt: new Date().toISOString() };
  } catch (error) {
    return { loginProblem: String(error?.message || 'The email could not be sent.') };
  }
}

// Emails one person the document and their link. An older unused link for the same document stops working.
// The same person cannot be emailed the same document again until RESEND_HOURS have passed, so nobody can be spammed.
const sending = new Set(); // "kind|email|slug" being emailed right now, so a double click cannot slip past the 6 hour rule
export async function send(options) {
  const key = [options.kind, String(options.email || '').toLowerCase(), options.slug || ''].join(
    '|',
  );
  if (sending.has(key)) throw new UserError('This is already being emailed. Please wait a moment.');
  sending.add(key);
  try {
    return await sendOnce(options);
  } finally {
    sending.delete(key);
  }
}
async function sendOnce({ kind, email, slug = '', by = '', origin = '', now = new Date() }) {
  if (!KINDS.includes(kind)) throw new UserError('Unknown kind of document.');
  const address = String(email || '').toLowerCase();
  if (!bill.emailReady())
    throw new UserError(
      'Email is not set up yet. Fill in Setup → Billing and emails (business name, email and Resend key): documents are signed from email.',
    );
  const base = publicOrigin(origin);
  const item = await subject({ kind, slug, email: address });
  // the 6 hour wait protects people from repeated emails; a changed text is new, so it can be emailed straight away
  const waitUntil = nextSendAt(kind, address, slug, item.stamp);
  if (waitUntil && new Date(waitUntil) > now)
    throw new UserError(
      `This was already emailed to ${address} at ${lastSent(kind, address, slug).sentAt.slice(0, 16).replace('T', ' ')} UTC. It can be sent again after ${waitUntil.slice(0, 16).replace('T', ' ')} UTC.`,
    );
  const token = newToken();
  const expiresAt = new Date(now.getTime() + VALID_DAYS * DAY);
  const link = `${base}/sign/${token}`;
  const { text, html } = mailBody(item, link, expiresAt.toISOString().slice(0, 10));
  await bill.sendMail({ to: address, subject: `Please sign: ${item.title}`, text, html });
  for (const old of records())
    if (old.status === 'pending' && old.kind === kind && old.email === address && old.slug === slug)
      put({ ...old, status: 'replaced' });
  return put({
    id: randomBytes(6).toString('hex'),
    kind,
    email: address,
    slug,
    title: item.title,
    docHash: item.hash,
    stamp: item.stamp,
    tokenHash: fingerprint(token),
    base,
    status: 'pending',
    sentAt: now.toISOString(),
    sentBy: by,
    expiresAt: expiresAt.toISOString(),
  });
}

// When we last emailed this person a link for this document (the Console shows "sent 3 May, waiting").
export const lastSent = (kind, email, slug = '') =>
  records()
    .filter(
      (record) =>
        record.kind === kind &&
        record.email === String(email).toLowerCase() &&
        record.slug === slug,
    )
    .sort((left, right) => right.sentAt.localeCompare(left.sentAt))[0] || null;

// The record of the latest signed copy of a document for this person.
export const lastSigned = (kind, email, slug = '') =>
  records()
    .filter(
      (record) =>
        record.kind === kind &&
        record.status === 'signed' &&
        record.email === String(email).toLowerCase() &&
        record.slug === slug,
    )
    .sort((left, right) => right.signedAt.localeCompare(left.signedAt))[0] || null;

// The earliest time this person may be emailed this document again ('' if never emailed, or if the text changed since).
export const nextSendAt = (kind, email, slug = '', stamp = '') => {
  const last = lastSent(kind, email, slug);
  return last && (!stamp || last.stamp === stamp)
    ? new Date(new Date(last.sentAt).getTime() + RESEND_HOURS * 3600 * 1000).toISOString()
    : '';
};

// ---- opening and signing ---------------------------------------------------------------------------------------------------------
function find(token) {
  if (!looksLikeToken(token)) return null;
  const hash = fingerprint(token);
  return records().find((record) => record.tokenHash === hash) || null;
}
const refusal = (record, now) => {
  if (!record) return 'This link is not valid. Ask us to send a new one.';
  if (record.status === 'signed')
    return 'This document is already signed. A copy was emailed to you.';
  if (record.status === 'replaced')
    return 'A newer link was sent to you after this one. Please use the newest email.';
  if (new Date(record.expiresAt) < now) return 'This link has expired. Ask us to send a new one.';
  return '';
};

// What the signing page shows.
export async function open(token, now = new Date()) {
  const record = find(token);
  const problem = refusal(record, now);
  if (problem) throw new UserError(problem);
  let item;
  try {
    item = await subject(record);
  } catch (error) {
    throw new UserError(`${error.message} Ask us to send a new link if you still need to sign.`);
  }
  if (item.hash !== record.docHash)
    throw new UserError(
      'The document was changed after this email was sent. Ask us to send you the new one.',
    );
  return { title: item.title, text: item.text, email: record.email, expiresAt: record.expiresAt };
}

// The copy emailed after signing: what was signed, by whom and when, and the true state of everyone who has to sign.
// `hideAdmins` is for a sales partner reading it: admins are shown as "An admin", like everywhere else in the Console.
const stamp = (iso) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
const standing = (roster, hideAdmins) => {
  const rows = roster.map((person) => {
    const shown = hideAdmins && !person.isPartner ? 'An admin' : person.name || person.email;
    const sub = hideAdmins && !person.isPartner ? '' : person.email;
    return { ...person, shown, sub, done: !!person.at };
  });
  const done = rows.filter((row) => row.done).length;
  const summary = !rows.length
    ? ''
    : done === rows.length
      ? `Everyone has signed (${done} of ${rows.length}).`
      : `${done} of ${rows.length} have signed. Still to sign: ${rows
          .filter((row) => !row.done)
          .map((row) => row.shown)
          .join(', ')}.`;
  return { rows, summary };
};
const confirmation = (item, record, who, at, roster, hideAdmins) => {
  const { rows, summary } = standing(roster || [], hideAdmins);
  const facts = [
    ['Signed as', who.name],
    ['Email', record.email],
    ['Date', stamp(at)],
    ['From', who.ip || 'unknown address'],
    ['Text fingerprint', record.docHash],
  ];
  const text = [
    `You signed: ${item.title}`,
    '',
    ...facts.map(([label, value]) => `${label.padEnd(17)}${value}`),
    '',
    ...(rows.length
      ? [
          `WHO HAS SIGNED  ${summary}`,
          ...rows.map((row) =>
            row.done
              ? `  [signed]   ${row.shown}${row.sub ? ` (${row.sub})` : ''}, ${stamp(row.at)}`
              : `  [waiting]  ${row.shown}${row.sub ? ` (${row.sub})` : ''}`,
          ),
          '',
        ]
      : []),
    'Signed by following the link in the email we sent to this address. Keep this message: it is your copy.',
    '',
    '-'.repeat(40),
    '',
    item.text,
  ].join('\n');
  const cell = 'padding:6px 0;vertical-align:top';
  const html = `<div style="font:15px/1.55 Segoe UI,Helvetica,Arial,sans-serif;max-width:640px;margin:0 auto;color:#20244A">
<p style="font-size:18px;margin:0 0 4px"><b>${escape(item.title)}</b></p>
<p style="margin:0 0 16px;color:#1d6b3a"><b>Signed. This is your copy.</b></p>
<table style="border-collapse:collapse;font-size:14px;width:100%;margin-bottom:18px">${facts
    .map(
      ([label, value]) =>
        `<tr><td style="${cell};color:#6b6f8e;width:130px">${escape(label)}</td><td style="${cell};word-break:break-all">${escape(value)}</td></tr>`,
    )
    .join('')}</table>
${
  rows.length
    ? `<div style="border:1px solid #e6e7f0;border-radius:10px;padding:14px 16px;margin-bottom:18px">
<p style="margin:0 0 8px"><b>Who has signed</b><br><span style="color:#6b6f8e;font-size:14px">${escape(summary)}</span></p>
<table style="border-collapse:collapse;font-size:14px;width:100%">${rows
        .map(
          (row) =>
            `<tr><td style="${cell};width:90px;color:${row.done ? '#1d6b3a' : '#8a5a00'}"><b>${row.done ? 'Signed' : 'Waiting'}</b></td><td style="${cell}">${escape(row.shown)}${row.sub ? `<br><span style="color:#6b6f8e">${escape(row.sub)}</span>` : ''}</td><td style="${cell};color:#6b6f8e;text-align:right">${row.done ? escape(stamp(row.at)) : ''}</td></tr>`,
        )
        .join('')}</table></div>`
    : ''
}
<p style="color:#6b6f8e;font-size:13px">Signed by following the link in the email we sent to this address. Keep this message: it is your copy.</p>
<hr style="border:none;border-top:1px solid #e6e7f0;margin:18px 0">
<pre style="white-space:pre-wrap;font:14px/1.5 Segoe UI,Helvetica,Arial,sans-serif">${escape(item.text)}</pre></div>`;
  return { text, html };
};

// The signer typed their name and confirmed. Records the signature, then emails the signed copy (to them and to us).
export async function complete(token, { name, ip = '', agent = '' }, now = new Date()) {
  const record = find(token);
  const problem = refusal(record, now);
  if (problem) throw new UserError(problem);
  const item = await subject(record);
  if (item.hash !== record.docHash)
    throw new UserError(
      'The document was changed after this email was sent. Ask us to send you the new one.',
    );
  const typed = String(name || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (typed.length < 3) throw new UserError('Type your full name to sign.');
  // a sales partner's first signature is what opens the door: their sign-in details are emailed then (never again on a re-sign)
  const firstSignature =
    record.kind === 'agreement' && !td.consents().some((consent) => consent.email === record.email);
  item.sign({ name: typed, ip, agent });
  for (const listener of signedListeners)
    try {
      await listener({ kind: record.kind, slug: record.slug });
    } catch (error) {
      console.error('after signing:', error); // the signature stands; whatever follows it can be started again
    }
  const at = now.toISOString();
  const login = firstSignature ? await sendLogin(record) : {};
  const signed = put({
    ...record,
    ...login,
    status: 'signed',
    signedAt: at,
    name: typed,
    ip: String(ip).slice(0, 64),
    agent: String(agent).slice(0, 200),
  });
  // the signature stands even if the copy cannot be sent; the record says so
  try {
    const roster = await item.roster();
    const who = { name: typed, ip };
    const partner = roster?.find((person) => person.email === record.email)?.isPartner ?? false;
    const subjectLine = `Signed: ${item.title}`;
    await bill.sendMail({
      to: record.email,
      subject: subjectLine,
      ...confirmation(item, record, who, at, roster, partner),
    });
    const ours = bill.billingSettings().email || '';
    if (ours && ours.toLowerCase() !== record.email)
      await bill.sendMail({
        to: ours,
        subject: `${typed} signed: ${item.title}`,
        ...confirmation(item, record, who, at, roster, false),
      });
    return {
      record: put({ ...signed, copyEmailedAt: new Date().toISOString() }),
      title: item.title,
    };
  } catch {
    return { record: signed, title: item.title };
  }
}

// ---- the signing page ----------------------------------------------------------------------------------------------------------------
export const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Sign</title>
<style>body{margin:0;background:#f4f5fb;font:16px/1.55 Segoe UI,Helvetica,Arial,sans-serif;color:#20244A}main{max-width:720px;margin:0 auto;padding:20px 16px 60px}
h1{font-size:22px;margin:18px 0 8px}pre{white-space:pre-wrap;word-wrap:break-word;background:#fff;border:1px solid #e6e7f0;border-radius:10px;padding:16px;font:14px/1.55 inherit;max-height:55vh;overflow:auto}
label{display:block;font-weight:600;margin:18px 0 6px}input[type=text]{width:100%;box-sizing:border-box;padding:12px;font-size:16px;border:1px solid #c9cce0;border-radius:8px}
button{margin-top:16px;padding:13px 22px;border:0;border-radius:8px;background:#2B3060;color:#fff;font-size:16px;font-weight:700;cursor:pointer}button:disabled{opacity:.5}
.note{color:#6b6f8e;font-size:14px}.bad{background:#fdecec;color:#8a1f1f;padding:12px 14px;border-radius:8px;margin-top:14px}.good{background:#e8f5ec;color:#1d6b3a;padding:14px;border-radius:8px}</style></head>
<body><main><div id="root" class="note">Loading…</div></main>
<script>
const token=location.pathname.split('/').pop();const root=document.getElementById('root');
const el=(tag,props={},...kids)=>{const node=Object.assign(document.createElement(tag),props);kids.forEach(k=>node.append(k));return node};
const show=(...nodes)=>root.replaceChildren(...nodes);
const call=async(options)=>{const res=await fetch('/sign-api/'+token,options);const data=await res.json();if(!res.ok)throw new Error(data.error||'Something went wrong.');return data};
call({}).then((doc)=>{
  const name=el('input',{type:'text',id:'name',autocomplete:'name',placeholder:'Your full name'});
  const button=el('button',{textContent:'I agree and sign'});
  const message=el('div');
  button.onclick=async()=>{button.disabled=true;message.className='';message.textContent='';
    try{await call({method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:name.value})});
      show(el('h1',{textContent:'Signed'}),el('div',{className:'good',textContent:'Thank you. Your signature is recorded and a signed copy was emailed to '+doc.email+'.'}));
    }catch(e){message.className='bad';message.textContent=e.message;button.disabled=false}};
  show(el('h1',{textContent:doc.title}),el('p',{className:'note',textContent:'Signing as '+doc.email+'. Read the document, then type your full name below.'}),el('pre',{textContent:doc.text}),
    el('label',{htmlFor:'name',textContent:'Type your full name to sign'}),name,
    el('p',{className:'note',textContent:'Typing your name and pressing the button is your signature. We keep this text, your name, the time and your email address and browser details as proof.'}),button,message);
}).catch((e)=>show(el('h1',{textContent:'This link cannot be used'}),el('div',{className:'bad',textContent:e.message})));
</script></body></html>`;
