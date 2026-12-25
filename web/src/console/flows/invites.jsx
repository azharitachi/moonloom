import React, { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { refresh, useTurn } from '../state/store.js';
import Field from '../ui/Field.jsx';
import Select from '../ui/Select.jsx';
import { SideHead, failBox } from '../ui/dialogs.jsx';
import { panel, toast } from '../ui/ui.js';

// A store an admin brought in belongs to the admins there were at the time. The admin it belongs to can invite another admin;
// that admin sees the store and signs its contract only after accepting.

function InvitePanel({ slug, name, options, close }) {
  const [to, setTo] = useState(options[0].value);
  return (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>{`Invite an admin to ${name}`}</h2>
      </SideHead>
      <div className="notice warn">
        {`Only the admins who were there when ${name} was brought in can see it. The admin you invite sees the store, its invoices and its contract only if they accept, and then they must sign the contract too.`}
      </div>
      <Field label="Admin">
        <Select value={to} options={options} onChange={setTo} label="Admin" block />
      </Field>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close()}>
          Cancel
        </button>
        <button
          type="button"
          className="btn p"
          data-testid="invite-send"
          onClick={async () => {
            try {
              await api('POST', '/api/invites', { slug, to });
              close(true);
              toast(`${to} was invited.`);
              refresh();
            } catch (error) {
              await failBox(error);
            }
          }}
        >
          Send the invitation
        </button>
      </div>
    </>
  );
}

// the form: which admin to invite
export async function inviteAdminPanel(slug, name, inCircle) {
  const team = await api('GET', '/api/team');
  const options = team.members
    .filter((member) => member.role === 'admin' && !inCircle.includes(member.email))
    .map((member) => ({ value: member.email, label: member.email }));
  if (!options.length) {
    await failBox(new Error('Every admin already has this store, or there is no other admin yet.'));
    return;
  }
  await panel((close) => <InvitePanel slug={slug} name={name} options={options} close={close} />);
}

// the invitations waiting for this admin, and the ones they sent (to take back)
export function InvitesBanner() {
  const turn = useTurn();
  const [data, setData] = useState({ received: [], sent: [] });
  useEffect(() => {
    let live = true;
    api('GET', '/api/invites')
      .catch(() => ({ received: [], sent: [] }))
      .then((next) => live && setData(next));
    return () => {
      live = false;
    };
  }, [turn]);
  const { received, sent } = data;
  if (!received.length && !sent.length) return null;
  const run = (invite, what, done) => async () => {
    try {
      await api('POST', `/api/invites/${invite.id}/${what}`);
      toast(done);
      refresh();
    } catch (error) {
      await failBox(error);
    }
  };
  return (
    <div className="card" style={{ marginBottom: 14 }} data-testid="invites">
      <h3 style={{ margin: '0 0 8px' }}>Store invitations</h3>
      {received.map((invite) => (
        <div
          className="row"
          style={{ margin: '6px 0' }}
          data-testid={`invite-${invite.slug}`}
          key={invite.id}
        >
          <span style={{ flex: 1 }}>
            {`${invite.from} invited you to ${invite.store}. If you accept, you see the store and sign its contract.`}
          </span>
          <button
            type="button"
            className="btn"
            onClick={run(invite, 'decline', 'Invitation declined.')}
          >
            Decline
          </button>
          <button
            type="button"
            className="btn p"
            data-testid="invite-accept"
            onClick={run(invite, 'accept', `You now have ${invite.store}. Sign its contract.`)}
          >
            Accept
          </button>
        </div>
      ))}
      {sent
        .filter((invite) => !received.some((entry) => entry.id === invite.id))
        .map((invite) => (
          <div className="row small muted" style={{ margin: '6px 0' }} key={invite.id}>
            <span style={{ flex: 1 }}>{`You invited ${invite.to} to ${invite.store}.`}</span>
            <button
              type="button"
              className="btn s"
              onClick={run(invite, 'cancel', 'Invitation taken back.')}
            >
              Take back
            </button>
          </div>
        ))}
    </div>
  );
}
