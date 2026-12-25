// Routes: an admin invites another admin to a store they brought in. The store belongs to the admins who were there when it was
// brought in; a later admin gets in only by being invited here and accepting. They then see the store and sign its contract.
import { actorStore } from '../lib/actor.mjs';
import { listCustomers } from '../../../scripts/lib/customers.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import { hashText } from '../../../scripts/lib/team.mjs';
import * as db from '../../../scripts/lib/db.mjs';
import * as td from '../lib/teamdata.mjs';
import * as ct from '../lib/contracts.mjs';
import * as bill from '../lib/invoices.mjs';
import { OWNER } from '../access.mjs';
import { Denied, NOT_HANDLED } from '../errors.mjs';

const KIND = 'invite';
const pending = () => db.all(KIND).map((item) => item.value);
const view = (invite) => ({
  id: invite.id,
  slug: invite.slug,
  store: invite.store,
  from: invite.from,
  to: invite.to,
  at: invite.at,
});

// Tells the invited admin by email, when email is set up. The invitation is in the Console either way.
async function tell(invite) {
  if (!bill.emailReady()) return;
  try {
    await bill.sendMail({
      to: invite.to,
      subject: `${invite.from} invited you to the store ${invite.store}`,
      text: `${invite.from} invited you to join the store ${invite.store}.\n\nOpen the Console and choose Contracts to accept or decline. If you accept, you will see the store and sign its contract.`,
    });
  } catch {
    // the invitation is still waiting in the Console
  }
}

export async function inviteRoutes({ method, path, body, m: match }) {
  if (!path.startsWith('/api/invites')) return NOT_HANDLED;
  const me = actorStore.getStore() || { email: OWNER, role: 'owner' };
  const email = String(me.email).toLowerCase();
  if (!['admin', 'owner'].includes(me.role))
    throw new Denied('Only an admin can invite or be invited.');

  if (method === 'GET' && path === '/api/invites') {
    return {
      received: pending()
        .filter((invite) => invite.to === email)
        .map(view),
      sent: pending()
        .filter((invite) => invite.from === email || me.role === 'owner')
        .map(view),
    };
  }

  if (method === 'POST' && path === '/api/invites') {
    const slug = String(body.slug || '');
    const to = String(body.to || '')
      .trim()
      .toLowerCase();
    const contract = ct.get(slug);
    if (!contract || !listCustomers().some((item) => item.slug === slug))
      throw new UserError('Unknown store.');
    if (!Array.isArray(contract.circle) || contract.endedAt)
      throw new UserError('This store is open to every admin already.');
    if (me.role !== 'owner' && contract.holder !== email)
      throw new Denied('Only the admin this store belongs to can invite another admin to it.');
    const admins = (await td.members()).filter((item) => item.role === 'admin');
    if (!admins.some((item) => item.email === to))
      throw new UserError('Choose an admin from the team.');
    if (contract.circle.includes(to)) throw new UserError('That admin already has this store.');
    if (pending().some((invite) => invite.slug === slug && invite.to === to))
      throw new UserError('That admin was already invited to this store.');
    const invite = {
      id: hashText(`${slug}${to}${Date.now()}`).slice(0, 12),
      slug,
      store: contract.store,
      from: email,
      to,
      at: new Date().toISOString(),
    };
    db.put(KIND, invite.id, invite);
    await tell(invite);
    return { invite: view(invite) };
  }

  const found = match(/^\/api\/invites\/([a-f0-9]+)\/(accept|decline|cancel)$/);
  if (method === 'POST' && found) {
    const invite = db.get(KIND, found[1]);
    if (!invite) throw new UserError('That invitation is no longer there.');
    const act = found[2];
    if (act === 'cancel') {
      if (invite.from !== email && me.role !== 'owner')
        throw new Denied('Only the admin who invited them can take the invitation back.');
    } else if (invite.to !== email) throw new Denied('This invitation is for someone else.');
    if (act === 'accept') {
      const contract = ct.get(invite.slug);
      if (!contract) throw new UserError('That store is gone.');
      ct.save(ct.addToCircle(contract, email)); // from now on they see the store and sign its contract
    }
    db.del(KIND, invite.id);
    return { ok: true };
  }
  return NOT_HANDLED;
}
