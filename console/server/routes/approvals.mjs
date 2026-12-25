// Routes: changes that need a second person to approve them.
import { actorStore } from '../lib/actor.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import * as team from '../../../scripts/lib/team.mjs';
import * as td from '../lib/teamdata.mjs';
import * as ct from '../lib/contracts.mjs';
import * as esign from '../lib/esign.mjs';
import * as newstore from '../lib/newstore.mjs';
import * as db from '../../../scripts/lib/db.mjs';
import { listCustomers } from '../../../scripts/lib/customers.mjs';
import { boxesOf } from '../lib/storeflow.mjs';
import { OWNER, execute, seen, viewApproval } from '../access.mjs';
import { cache, jobs } from '../tasks.mjs';
import { Denied, NOT_HANDLED } from '../errors.mjs';

const esignLast = (email, slug) => esign.lastSent('contract', email, slug)?.sentAt || '';

// Changes that need a second person to approve them.
export async function approvalRoutes({ method, path, body, query, m: match }) {
  let ac;
  const me = actorStore.getStore() || { email: OWNER, role: 'owner' };
  const isApprover = team.isApprover(me.role);
  if (method === 'GET' && path === '/api/approvals') {
    const all = [];
    const visible = await seen();
    for (const item of td.approvals().slice(0, 150)) {
      if (!isApprover && item.by !== me.email) continue;
      if (visible.hides({ slug: item.slug })) continue;
      all.push(await viewApproval(item, me));
    }
    return { approvals: all };
  }
  // the road of a requested store: who approved, who signed the contract, whether it is built and live
  if (method === 'GET' && (ac = match(/^\/api\/approvals\/([a-f0-9]+)\/workflow$/))) {
    const item = td.approval(ac[1]);
    if (!item || item.path !== '/api/onboard' || (!isApprover && item.by !== me.email))
      throw new UserError('There is no workflow for this request.');
    const visible = await seen();
    const view = await viewApproval(item, me);
    const slug = newstore.slugOf(item.body || {});
    const contract = ct.get(slug);
    const signers = await td.signers();
    const progress = contract ? ct.progress(contract, signers) : null;
    const record = listCustomers().find((customer) => customer.slug === slug);
    const status = record ? cache.get(slug)?.value || db.get('status', slug) || null : null;
    const job = [...jobs.values()]
      .filter((one) => one.store === slug && /^Set up/.test(one.title))
      .sort((left, right) => right.startedAt - left.startedAt)[0];
    const emailed = (email) => esignLast(email, slug);
    return {
      store: item.body?.name || slug,
      boxes: boxesOf({
        by: visible.name(item.by),
        at: item.at,
        store: item.body?.name || slug,
        approval: {
          status: view.status,
          note: view.note,
          approved: view.votes
            .filter((vote) => vote.vote === 'approve')
            .map((vote) => ({ who: vote.email, at: vote.at })),
          rejected: view.votes
            .filter((vote) => vote.vote === 'reject')
            .map((vote) => ({ who: vote.email, at: vote.at, note: vote.note })),
          waiting: view.waitingFor,
        },
        contract: contract
          ? {
              ended: !!contract.endedAt,
              endedReason: contract.endedReason || '',
              people: progress.need.map((email) => {
                const signature = contract.signatures.find((one) => one.email === email);
                return {
                  who: visible.name(email),
                  signed: !!signature,
                  at: signature?.at || '',
                  emailedAt: emailed(email),
                };
              }),
            }
          : null,
        setup: !job
          ? 'none'
          : job.status === 'running'
            ? 'running'
            : job.status === 'done'
              ? 'done'
              : 'failed',
        setupError: job?.error || '',
        live: {
          exists: !!record,
          isLive: !!(record && (record.remote || record.driver === 'pg')),
          active: status?.managed ? status.active : undefined,
          expiresAt: status?.expiresAt || '',
        },
      }),
    };
  }
  if ((ac = match(/^\/api\/approvals\/([a-f0-9]+)\/(vote|cancel|run)$/)) && method === 'POST') {
    let approval = td.approval(ac[1]);
    if (!approval) throw new UserError('Unknown request.');
    const list = await td.approvers();
    if (ac[2] === 'cancel')
      return { approval: await viewApproval(td.save(team.cancel(approval, me.email)), me) };
    if (ac[2] === 'vote') {
      approval = td.save(
        team.castVote(approval, list, {
          email: me.email,
          role: me.role,
          vote: body.vote,
          note: body.note,
        }),
      );
      if (approval.status === 'approved') approval = await execute(approval, list);
      return { approval: await viewApproval(approval, me) };
    }
    if (!isApprover) throw new Denied('Only an admin can run it.');
    if (approval.status !== 'approved')
      throw new UserError(`This request is ${approval.status}, so it cannot be run now.`);
    return { approval: await viewApproval(await execute(approval, list), me) };
  }
  return NOT_HANDLED;
}
