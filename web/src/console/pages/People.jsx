import React, { useState } from 'react';
import { api } from '../lib/api.js';
import { plural } from '../lib/format.js';
import { pending, usePage } from '../lib/usePage.jsx';
import { ROLE_NAME, refresh } from '../state/store.js';
import Field from '../ui/Field.jsx';
import Icon from '../ui/Icon.jsx';
import MobileTabs from '../ui/MobileTabs.jsx';
import { SideHead, confirmBox, failBox, showSecret } from '../ui/dialogs.jsx';
import { panel, toast } from '../ui/ui.js';

let savedTab = '';

function AddPanel({ role, close }) {
  const [email, setEmail] = useState('');
  const who = role === 'admin' ? 'admin' : 'sales partner';
  const add = async () => {
    try {
      const data = await api('POST', '/api/team/add', { email, role });
      close();
      if (role === 'admin')
        await showSecret(
          'Admin added',
          'Give them this password over a private channel. It is shown only once. They are asked to choose their own password the first time they sign in.',
          `Email:     ${data.email}\nPassword:  ${data.password}`,
        );
      else
        toast(
          data.agreementEmailed
            ? `The agreement was emailed to ${data.email}. Their sign-in details are emailed when they sign it.`
            : `The agreement was NOT emailed: ${data.agreementEmailProblem}`,
        );
      refresh();
    } catch (error) {
      await failBox(error);
    }
  };
  return (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>{`Add ${role === 'admin' ? 'an' : 'a'} ${who}`}</h2>
      </SideHead>
      <div className="notice">
        {role === 'admin'
          ? 'They sign in with this email and a password you give them, plus a code sent to their email. They can then do everything in the Console and approve what sales partners ask for.'
          : 'They sign in with the email and password we send them, plus a code sent to their email. We email them the sales partner agreement. When they sign it, their sign-in details are emailed to them: you do not need to send a password.'}
      </div>
      <Field label="Email">
        <input
          type="email"
          placeholder="name@example.com"
          autoComplete="off"
          required
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && add()}
        />
      </Field>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close()}>
          Cancel
        </button>
        <button type="button" className="btn p" onClick={add}>
          {role === 'admin' ? 'Add admin' : 'Add sales partner'}
        </button>
      </div>
    </>
  );
}

async function resetManager(email) {
  if (
    !(await confirmBox(
      'Make a new password?',
      `${email} will need the new password to sign in. The old one stops working.`,
      'Make new password',
    ))
  )
    return;
  try {
    const data = await api('POST', '/api/team/password', { email });
    await showSecret(
      'New password',
      'Give it to them over a private channel. It is shown only once. They must choose their own password the next time they sign in.',
      `Email:     ${data.email}\nPassword:  ${data.password}`,
    );
  } catch (error) {
    await failBox(error);
  }
}
async function removeManager(email, role = 'manager') {
  if (
    !(await confirmBox(
      role === 'manager' ? `Remove ${email}?` : `Revoke access of ${email}?`,
      'They are signed out at their next click and cannot sign in again. Requests of theirs that nobody answered yet are cancelled. Their signed agreements and history stay.',
      role === 'manager' ? 'Remove' : 'Revoke access',
      true,
    ))
  )
    return;
  try {
    const data = await api('POST', '/api/team/remove', { email });
    toast(
      data.cancelled
        ? `Removed. ${plural(data.cancelled, 'waiting request')} cancelled.`
        : 'Removed.',
    );
    refresh();
  } catch (error) {
    await failBox(error);
  }
}

// who is signed in, and the People screen: the owner sees Admins and Sales partners, an admin sees Sales partners
export default function People() {
  const state = usePage(() => api('GET', '/api/team'));
  const [asked, setAsked] = useState(savedTab);
  const wait = pending(state);
  if (wait) return wait;
  const { data } = state;
  const tabs = [
    ...(data.canAddAdmin ? [{ role: 'admin', label: 'Admins' }] : []),
    { role: 'manager', label: 'Sales partners' },
  ];
  const tab = (tabs.find((entry) => entry.role === asked) || tabs[0]).role;
  const admins = tab === 'admin';
  const rows = data.members.filter((member) =>
    admins ? member.role !== 'manager' : member.role === 'manager',
  );
  let lead =
    'Sales partners can look at stores, but everything they change waits until every admin approves it. Choose what they may do under Access.';
  if (admins)
    lead =
      'Admins can do everything in the Console except add or remove other admins. They approve what sales partners ask for. What they may do is set under Access. You can also add admins from your computer with node scripts/cloud-console-admins.mjs add --email=… --role=admin.';
  else if (data.canAddAdmin)
    lead =
      'Sales partners can look at stores, but everything they change waits until every admin approves it. What they may do is set under Access.';
  return (
    <>
      <div className="head">
        <div>
          <h1>People</h1>
          <p className="lead">{lead}</p>
        </div>
        <span className="sp" />
        <button
          type="button"
          className="btn p"
          data-testid={admins ? 'add-admin' : 'add-partner'}
          disabled={!data.managersReady}
          onClick={() =>
            panel((close) => <AddPanel role={admins ? 'admin' : 'manager'} close={close} />)
          }
        >
          <Icon name="plus" />
          {admins ? 'Add an admin' : 'Add a sales partner'}
        </button>
      </div>
      <MobileTabs
        label="Show"
        items={tabs.map((entry) => ({ key: entry.role, label: entry.label }))}
        active={tab}
        onPick={(role) => {
          savedTab = role;
          setAsked(role);
        }}
      />
      <div className="tabs has-m" style={{ marginBottom: 12 }}>
        {tabs.map((entry) => (
          <a
            key={entry.role}
            href="#"
            className={entry.role === tab ? 'on' : ''}
            data-testid={`people-tab-${entry.role}`}
            onClick={(event) => {
              event.preventDefault();
              savedTab = entry.role;
              setAsked(entry.role);
            }}
          >
            {entry.label}
          </a>
        ))}
      </div>
      {data.managersReady ? null : (
        <div className="notice warn" style={{ marginBottom: 16 }}>
          The sign-in page is out of date, so a sales partner could get full access. Update the
          online Console from the computer it was set up from first, then come back.
        </div>
      )}
      <div className="card">
        <table>
          <tbody>
            <tr>
              {(admins ? ['Person', 'Role', ''] : ['Person', 'Agreement', '']).map(
                (item, index) => (
                  <th key={item || index}>{item}</th>
                ),
              )}
            </tr>
            {rows.map((row) => (
              <tr key={row.email}>
                <td>
                  <b>{row.email}</b>
                  {row.email === data.me ? ' (you)' : ''}
                </td>
                <td>
                  {admins ? (
                    <span className="pill ok">{ROLE_NAME[row.role]}</span>
                  ) : (
                    <span className={`pill ${row.signed ? 'ok' : 'soon'}`}>
                      {row.signed ? 'Signed' : 'Not signed yet'}
                    </span>
                  )}
                  {!admins && row.signed ? (
                    <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                      {row.loginEmailed
                        ? 'Sign-in details emailed'
                        : row.loginProblem
                          ? `Sign-in details NOT emailed: ${row.loginProblem} Use New password.`
                          : ''}
                    </div>
                  ) : null}
                </td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {row.role === 'manager' ? (
                    <button type="button" className="btn s" onClick={() => resetManager(row.email)}>
                      New password
                    </button>
                  ) : null}
                  {row.role === 'manager' && !row.signed ? (
                    <button
                      type="button"
                      className="btn s"
                      data-testid={`email-agreement-${row.email}`}
                      onClick={async () => {
                        try {
                          await api('POST', '/api/consent/send', { email: row.email });
                          toast(`The agreement was emailed to ${row.email}.`);
                        } catch (error) {
                          await failBox(error);
                        }
                      }}
                    >
                      Email agreement
                    </button>
                  ) : null}
                  {row.role === 'manager' ? ' ' : null}
                  {row.canRemove ? (
                    <button
                      type="button"
                      className="btn s d"
                      data-testid={`remove-${row.email}`}
                      onClick={() => removeManager(row.email, row.role)}
                    >
                      {row.role === 'manager' ? 'Remove' : 'Revoke access'}
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length ? null : (
          <p className="muted" style={{ margin: '12px 0 0' }}>
            {admins
              ? 'No admins yet. Add one to share the work.'
              : 'No sales partners yet. Add one to give someone limited access.'}
          </p>
        )}
      </div>
    </>
  );
}
