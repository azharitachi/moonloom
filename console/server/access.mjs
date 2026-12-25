// Who is asking and what they may see or do: owner, admins and sales partners, and changes that need a second person to approve.
import { actorStore } from './lib/actor.mjs';
import { listCustomers } from '../../scripts/lib/customers.mjs';
import { UserError } from '../../scripts/lib/subscription-core.mjs';
import * as team from '../../scripts/lib/team.mjs';
import * as td from './lib/teamdata.mjs';
import * as ct from './lib/contracts.mjs';
import * as stepup from './lib/stepup.mjs';
import { AdminError } from '../../scripts/lib/admins.mjs';
import { safeSettings } from './settings.mjs';
import { CLOUD } from './config.mjs';
import { Busy, Denied } from './errors.mjs';
import { handle } from './routes/index.mjs';
import { jobs } from './tasks.mjs';
import { memberRoutes } from './routes/member.mjs';

// ---- roles, approvals ------------------------------------------------------------------------------------------------------
export const OWNER = td.OWNER();

export const nudged = new Map();

// store -> when the shop was last asked to build its index

// ---- what the owner keeps to themselves --------------------------------------------------------------------------------------------
// Everything the owner does (the stores they set up, their tasks, their entries in the audit trail, the invoices of those stores) is
// invisible to everyone else, and the owner's name is never shown to anyone else: an owner who approves or signs appears as "An admin".
export const AN_ADMIN = 'An admin';

const ownedByOwner = (item, owner) =>
  item.createdByRole === 'owner' || (!!item.createdBy && item.createdBy === owner);

export const emailing = new Set();

// handover emails being sent right now
// the sales partner a store belongs to: the one on its contract (a handover changes it), else the one who brought it in
export const partnerOf = (customer, sales) => {
  const key = ct.get(customer.slug);
  if (key) return String(key.partner || '').toLowerCase();
  return customer.createdByRole === 'manager' || sales.has(customer.createdBy)
    ? String(customer.createdBy || '').toLowerCase()
    : '';
};

// what the person making this request may see
export async function seen() {
  const me = actorStore.getStore();
  const owner = await td.ownerEmail();
  const all = listCustomers();
  const own = !me || me.role === 'owner';
  const ownerStores = new Set(
    all.filter((item) => ownedByOwner(item, owner)).map((item) => item.slug),
  );
  const hidden = own ? new Set() : new Set(ownerStores);
  // a store an admin brought in belongs to the admins there were then: later admins do not see it
  if (me?.role === 'admin')
    for (const item of all) {
      const circle = ct.get(item.slug)?.circle;
      if (Array.isArray(circle) && !circle.includes(String(me.email).toLowerCase()))
        hidden.add(item.slug);
    }
  // a sales partner sees only the stores that are theirs: the ones they brought in, or that were handed over to them
  if (me?.role === 'manager') {
    const sales = new Set(
      (await td.members()).filter((item) => item.role === 'manager').map((item) => item.email),
    );
    for (const item of all)
      if (partnerOf(item, sales) !== String(me.email).toLowerCase()) hidden.add(item.slug);
  }
  return {
    own,
    owner,
    ownerStores, // stores the owner set up: no contract is needed for them
    hidden, // stores this person must not see
    customers: all.filter((item) => !hidden.has(item.slug)),
    // something the owner did (a task, an audit entry), or that belongs to a store this person cannot see
    hides: (item) =>
      !own &&
      (item.role === 'owner' ||
        (!!item.by && item.by === owner) ||
        (!!item.slug && hidden.has(item.slug)) ||
        (!!item.store && hidden.has(item.store))),
    name: (email) => (!own && email === owner ? AN_ADMIN : email),
  };
}

export const unknownStore = () => new UserError('Unknown store.');

export const rethrowAdmin = (error) => {
  throw error instanceof AdminError || error instanceof team.TeamError
    ? new UserError(error.message)
    : error;
};

export const managerSettings = () => {
  const {
    support_name,
    support_email,
    support_phone,
    support_whatsapp,
    support_hours,
    tz,
    domain,
  } = safeSettings();
  return {
    support_name,
    support_email,
    support_phone,
    support_whatsapp,
    support_hours,
    tz,
    domain,
  };
};

// Who is making this request. The gate Worker sets these headers after it has checked the password and the emailed code.
// On this computer there is one operator (the owner). Tests may pose as other people with MOONLOOM_ROLES_TEST=1.
export function identify(req) {
  const callback = (key) => String(req.headers[key] || '').trim();
  if (CLOUD || process.env.MOONLOOM_ROLES_TEST === '1') {
    const role = callback('x-console-role').toLowerCase();
    return {
      email: callback('x-console-user').toLowerCase() || OWNER,
      role: team.ROLES.includes(role) ? role : role ? 'manager' : CLOUD ? 'admin' : 'owner', // an old gate sends no role: those people were all admins
      roleKnown: !!role,
      ip: callback('x-console-ip'),
      agent: callback('user-agent'),
      confirm: { id: callback('x-confirm-id'), code: callback('x-confirm-code') }, // the emailed code, on the second try
      origin: callback('x-console-origin'), // the address the online Console is opened at: signing links are built from it
    };
  }
  return {
    email: OWNER,
    role: 'owner',
    roleKnown: true,
    ip: '127.0.0.1',
    agent: callback('user-agent'),
    confirm: { id: callback('x-confirm-id'), code: callback('x-confirm-code') },
  };
}

// Every request passes here. Sales partners can look; what they change becomes a request for all owners and admins to approve.
export async function gate(actor, method, path, body, query) {
  // someone with a free account: their own page and nothing more
  if (actor.role === 'member') return memberRoutes(actor, method, path, body);
  // adding or updating a store needs the code we email to the person asking, whoever they are
  if (stepup.needsCode(method, path))
    await stepup.require_(actor, method, path, body, () =>
      team.describeAction(
        method,
        path,
        body,
        (slug) => listCustomers().find((item) => item.slug === slug)?.name || slug,
      ),
    );
  if (actor.role === 'admin') {
    // the owner can switch kinds of work off for admins (Access screen)
    const key = team.permKey(method, path);
    if (key && td.perms('admin')[key] === false)
      throw new Denied('You do not have access to this.');
  }
  if (actor.role !== 'manager') return handle(method, path, body, query);
  const kind = team.classify(method, path, td.perms('manager'));
  if (!/^\/api\/(me|consent)(\/|$)/.test(path) && !td.hasAccepted(actor.email))
    throw new Denied(
      'Read and accept the sales partner agreement to continue.',
      403,
      'consent_required',
    );
  if (kind === 'deny')
    throw new Denied('Your access does not include this. Ask an admin if you need it.');
  if (kind === 'approval') {
    const slug = team.storeOf(path);
    const rec = slug ? (await seen()).customers.find((customer) => customer.slug === slug) : null;
    if (slug && !rec) throw unknownStore();
    const request = td.request({
      title: team.describeAction(method, path, body, () => rec?.name || slug),
      slug,
      method,
      path,
      body,
      by: actor.email,
    });
    return { needsApproval: true, approval: await viewApproval(request, actor) };
  }
  return handle(method, path, body, query);
}

// run what was approved, as the sales partner who asked (so history shows who asked and who approved)
export async function execute(value, approverList) {
  try {
    const out = await actorStore.run(
      { email: value.by, role: 'manager', via: approverList, roleKnown: true },
      () => handle(value.method, value.path, value.body, new URLSearchParams()),
    );
    td.trim();
    return td.save(
      out?.job
        ? { ...value, status: 'running', jobId: out.job, note: '' }
        : { ...value, status: 'done', note: '' },
    );
  } catch (error) {
    if (error instanceof Busy)
      return td.save({
        ...value,
        status: 'approved',
        note: `${error.message} Press "Run now" when it has finished.`,
      });
    return td.save({
      ...value,
      status: 'failed',
      note: String(error.message || error)
        .split('\n')[0]
        .slice(0, 300),
    });
  }
}

export async function viewApproval(value, me) {
  const visible = await seen();
  const list = await td.approvers();
  if (value.status === 'running') {
    const job = jobs.get(value.jobId);
    if (!job)
      value = td.save({
        ...value,
        status: 'done',
        note: 'It started before the Console was last restarted.',
      });
    else if (job.status !== 'running')
      value = td.save({
        ...value,
        status: job.status === 'done' ? 'done' : 'failed',
        note: job.status === 'done' ? '' : job.error.slice(0, 300),
      });
  }
  let tally = team.tally(value, list);
  // someone who had to approve was removed, and everyone left has approved: it can go ahead
  if (
    value.status === 'pending' &&
    value.votes.length &&
    !tally.waitingFor.length &&
    !tally.rejected
  ) {
    value = await execute(td.save({ ...value, status: 'approved' }), list);
    tally = team.tally(value, list);
  }
  return {
    id: value.id,
    title: value.title,
    slug: value.slug,
    store: visible.customers.find((customer) => customer.slug === value.slug)?.name || '',
    action: team.actionOf(value.path),
    risky: team.isRisky(value.path),
    by: value.by,
    byName: visible.name(value.by),
    at: value.at,
    needed: list.length,
    approvedBy: tally.approved.length,
    status: value.status,
    note: value.note,
    jobId: value.jobId,
    details: team.summarizeBody(value.body),
    votes: value.votes.map((vote) => ({ ...vote, email: visible.name(vote.email) })),
    waitingFor: value.status === 'pending' ? tally.waitingFor.map(visible.name) : [],
    mine: value.by === me.email,
    canVote:
      list.includes(me.email) &&
      value.status === 'pending' &&
      !value.votes.some((vote) => vote.email === me.email),
    canRun: team.isApprover(me.role) && value.status === 'approved',
    canCancel: value.status === 'pending' && value.by === me.email,
  };
}
