// Routes: who is signed in, the team, and what sales partners may do.
import { actorStore } from '../lib/actor.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import * as team from '../../../scripts/lib/team.mjs';
import * as td from '../lib/teamdata.mjs';
import * as esign from '../lib/esign.mjs';
import * as bill from '../lib/invoices.mjs';
import { OWNER, rethrowAdmin, seen } from '../access.mjs';
import { Denied, NOT_HANDLED } from '../errors.mjs';
import { CLOUD } from '../config.mjs';

// Who is signed in, the team, and what sales partners may do.
export async function teamRoutes({ method, path, body, query, m: match }) {
  const me = actorStore.getStore() || { email: OWNER, role: 'owner' };
  const isApprover = team.isApprover(me.role);
  if (method === 'GET' && path === '/api/me') {
    const out = { email: me.email, role: me.role, canApprove: isApprover };
    if (me.role === 'manager') {
      out.needsConsent = !td.hasAccepted(me.email);
      out.can = td.perms('manager'); // so the screens can hide what would be refused
    } else {
      if (me.role === 'admin') out.can = td.perms('admin');
      const list = await td.approvers();
      out.waiting = list.includes(me.email)
        ? td
            .approvals()
            .filter(
              (item) =>
                item.status === 'pending' && !item.votes.some((vote) => vote.email === me.email),
            ).length
        : 0;
      out.approvers = list.length;
    }
    return out;
  }
  if (path === '/api/consent') {
    if (method === 'GET') {
      const ag = td.agreement();
      const sent = esign.lastSent('agreement', me.email);
      return {
        agreement: { title: ag.title, text: ag.text, version: ag.version },
        accepted: td.hasAccepted(me.email),
        required: me.role === 'manager',
        emailedAt: sent?.status === 'pending' ? sent.sentAt : '',
        emailReady: bill.emailReady(),
      };
    }
    if (method === 'POST') {
      if (me.role !== 'manager') throw new UserError('Only sales partners sign this agreement.');
      if (body.accept)
        throw new UserError(
          'The agreement is signed from the email we send you, not here. Press "Email me the agreement", then open the email.',
        );
      td.sign({ email: me.email, name: body.name, accept: false, ip: me.ip, agent: me.agent });
      return { accepted: false };
    }
  }
  // email the agreement (and the link to sign it) to the signed-in sales partner, or, for an admin, to a partner who has not signed
  if (method === 'POST' && path === '/api/consent/send') {
    const email = me.role === 'manager' ? me.email : String(body.email || '').toLowerCase();
    if (me.role !== 'manager' && !team.isApprover(me.role))
      throw new Denied('Only an admin can do this.');
    await esign.send({ kind: 'agreement', email, by: me.email, origin: me.origin });
    return { emailedTo: email };
  }
  if (
    path.startsWith('/api/team') ||
    path.startsWith('/api/agreements') ||
    path.startsWith('/api/perms')
  ) {
    if (!isApprover) throw new Denied('Only an admin can do this.');
  }
  if (method === 'GET' && path === '/api/team') {
    const visible = await seen();
    const signed = new Set(
      td
        .consents()
        .filter((item) => item.decision === 'accepted' && item.hash === td.agreement().hash)
        .map((item) => item.email),
    );
    return {
      me: me.email,
      managersReady: !CLOUD || me.roleKnown,
      // the owner sees everyone; admins see everyone except the owner
      members: (await td.members())
        .filter((item) => visible.own || item.role !== 'owner')
        .map((item) => ({
          ...item,
          signed: item.role === 'manager' ? signed.has(item.email) : null,
          loginEmailed:
            item.role === 'manager' && signed.has(item.email)
              ? Boolean(esign.lastSigned('agreement', item.email)?.loginEmailedAt)
              : null,
          loginProblem:
            item.role === 'manager' && signed.has(item.email)
              ? esign.lastSigned('agreement', item.email)?.loginProblem || ''
              : '',
          canRemove:
            item.role !== 'owner' &&
            item.email !== me.email &&
            (visible.own || item.role === 'manager'),
        })),
      canAddAdmin: visible.own,
    };
  }
  if (method === 'POST' && path === '/api/team/add') {
    if (CLOUD && !me.roleKnown)
      throw new UserError(
        'The sign-in page is out of date, so sales partners could get full access. Update the online Console from the computer it was set up from first.',
      );
    const role = body.role === 'admin' ? 'admin' : 'manager';
    if (role === 'admin' && !(await seen()).own)
      throw new Denied('You do not have access to this.');
    const added = await td.addManager(body.email, '', role).catch(rethrowAdmin);
    if (role !== 'manager') return added;
    // A sales partner never gets a password from us to pass on: the agreement is emailed now, and their sign-in details are
    // emailed to them when they sign it.
    const { password: _unused, ...partner } = added;
    try {
      await esign.send({ kind: 'agreement', email: added.email, by: me.email, origin: me.origin });
      return { ...partner, agreementEmailed: true };
    } catch (error) {
      return { ...partner, agreementEmailed: false, agreementEmailProblem: error.message };
    }
  }
  if (method === 'POST' && path === '/api/team/password') {
    const who = (await td.members()).find(
      (item) => item.email === String(body.email || '').toLowerCase(),
    );
    if (!who || who.role !== 'manager')
      throw new UserError('Only a sales partner password can be reset here.');
    return td.resetManagerPassword(body.email).catch(rethrowAdmin);
  }
  if (method === 'POST' && path === '/api/team/remove') {
    // the owner can take access away from anyone; an admin only from sales partners
    const email = String(body.email || '')
      .trim()
      .toLowerCase();
    const who = (await td.members()).find((item) => item.email === email);
    if (!who || (!(await seen()).own && who.role === 'owner'))
      throw new UserError(`${email || 'That person'} is not on the team.`);
    if (who.role === 'owner' || email === me.email)
      throw new UserError('You cannot remove your own access.');
    if (who.role !== 'manager' && !(await seen()).own)
      throw new Denied('You do not have access to this.');
    return td.removeMember(email).catch(rethrowAdmin);
  }
  // what each kind of person may do (Access screen): the owner sets it for admins and sales partners, an admin only for sales partners
  if (path === '/api/perms') {
    if (!isApprover) throw new Denied('You do not have access to this.');
    const mine = me.role === 'owner' ? ['admin', 'manager'] : ['manager'];
    if (method === 'GET')
      return {
        groups: [...new Set(team.PERMS.map((perm) => perm.group))].map((item) => ({
          group: item,
          items: team.PERMS.filter((perm) => perm.group === item).map(({ key, label, hint }) => ({
            key,
            label,
            hint,
          })),
        })),
        roles: mine.map((item) => ({
          role: item,
          label: item === 'admin' ? 'Admins' : 'Sales partners',
        })),
        perms: Object.fromEntries(mine.map((item) => [item, td.perms(item)])),
        defaults: team.defaultPerms(),
      };
    if (method === 'PUT') {
      const role = body.role || 'manager';
      if (!mine.includes(role)) throw new Denied('You do not have access to this.');
      return {
        role,
        perms: await Promise.resolve(td.savePerms(role, body.perms || {}, me.email)).catch(
          rethrowAdmin,
        ),
      };
    }
  }
  return NOT_HANDLED;
}
