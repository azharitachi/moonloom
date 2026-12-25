import { useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import { useFeatures } from '../../shared/hooks/useSettings.js';
import { areaEnabled } from '../components/adminLinks.js';
import DataTable from '../components/DataTable.jsx';
import Badge from '../components/ui/Badge.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import SignInAsPanel from '../components/SignInAsPanel.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { ErrorMessage, PageSkeleton } from '../../shared/components/ui/Feedback.jsx';
import './team.css';

const STATUS = {
  active: { tone: 'ok', text: 'Active' },
  invited: { tone: 'warn', text: 'Invited' },
  expired: { tone: 'danger', text: 'Invite expired' },
  revoked: { tone: 'danger', text: 'Access revoked' },
};
const EMPTY = { name: '', email: '', phone: '' };

// Turning something on also turns "View" on; turning "View" off turns the rest of that area off.
function toggle(list, area, action, on) {
  const key = (item) => `${area.key}.${item}`;
  const next = new Set(list);
  if (on) {
    next.add(key(action));
    if (area.actions.includes('view')) next.add(key('view'));
  } else if (action === 'view') area.actions.forEach((item) => next.delete(key(item)));
  else next.delete(key(action));
  return [...next];
}

export default function AdminTeam() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(null); // null closed · { name, email, phone }
  const [editing, setEditing] = useState(null); // { member, permissions }
  const [busy, setBusy] = useState('');
  const toast = useToast();
  const features = useFeatures();
  const confirm = useConfirm();
  const [signInAsOpen, setSignInAsOpen] = useState(false);
  const load = () =>
    adminApi.team
      .get()
      .then(setData)
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    load();
  }, []);
  if (!data) return error ? <ErrorMessage message={error} /> : <PageSkeleton />;

  const header = (
    <PageHeader
      title="Team"
      subtitle="Give staff their own login and choose what each person may see, change and delete."
    />
  );
  // only the modules this store has switched on are offered; permissions already given for another module are kept as they are
  const areas = data.areas.filter((area) => areaEnabled(area.key, features));
  const offered = new Set(areas.map((area) => area.key));
  const hidden = (list) => list.filter((item) => !offered.has(item.split('.')[0]));
  const countOf = (list) => list.length - hidden(list).length;
  if (!data.enabled)
    return (
      <>
        {header}
        <Callout tone="info" title="Team logins are not switched on for this store">
          Ask your service provider to turn on the team, then you can add staff here.
        </Callout>
      </>
    );

  const full = data.limit > 0 && data.members.length >= data.limit;
  const run = async (name, work, done) => {
    setBusy(name);
    setError('');
    try {
      await work();
      if (done) toast(done);
      await load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy('');
    }
  };
  const emailNote = (result) =>
    result.emailed
      ? `Login details emailed to ${result.member.email}`
      : `${result.member.name} was added, but the email could not be sent. Remove them and add them again once emails are working.`;

  const add = async () => {
    setBusy('add');
    setError('');
    try {
      const result = await adminApi.team.add(adding);
      toast(emailNote(result));
      setAdding(null);
      await load();
      setEditing({ member: result.member, permissions: [] }); // next: choose what they may do
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy('');
    }
  };
  const savePermissions = () =>
    run(
      'perm',
      async () => {
        await adminApi.team.setPermissions(editing.member.id, editing.permissions);
        setEditing(null);
      },
      'Permissions saved',
    );
  const revoke = async (member) => {
    if (
      !(await confirm({
        title: `Revoke access for ${member.name}?`,
        text: 'They are signed out at once and cannot sign in again until you give access back. Their permissions are kept.',
        confirmLabel: 'Revoke access',
        danger: true,
      }))
    )
      return;
    run('revoke', () => adminApi.team.revoke(member.id), 'Access revoked');
  };
  const remove = async (member) => {
    if (
      !(await confirm({
        title: `Remove ${member.name}?`,
        text: 'The login is deleted for good. Their past changes stay in Activity.',
        confirmLabel: 'Remove staff member',
        danger: true,
      }))
    )
      return;
    run('remove', () => adminApi.team.remove(member.id), 'Staff member removed');
  };

  return (
    <>
      {header}
      <div className="stack" style={{ gap: 12 }}>
        <div className="row between" style={{ alignItems: 'center' }}>
          <span className="muted">
            {data.members.length}
            {data.limit > 0 ? ` of ${data.limit}` : ''} staff member
            {data.members.length === 1 ? '' : 's'}
          </span>
          <span className="row" style={{ gap: 8 }}>
            <Button
              variant="soft"
              onClick={() => setSignInAsOpen(true)}
              data-testid="team-signin-as"
            >
              Sign in as…
            </Button>
            <Button
              disabled={full}
              onClick={() => {
                setError('');
                setAdding({ ...EMPTY });
              }}
              data-testid="add-staff"
            >
              Add staff
            </Button>
          </span>
        </div>
        <SignInAsPanel open={signInAsOpen} onClose={() => setSignInAsOpen(false)} />
        {full && (
          <Callout tone="info" title="You have reached your staff limit">
            Remove someone, or contact support to add more.
          </Callout>
        )}
        <ErrorMessage message={!adding && !editing ? error : ''} />
        <DataTable
          rows={data.members}
          rowTestId="staff-row"
          empty={{
            icon: 'users',
            title: 'No staff yet',
            text: 'Add a staff member. They get an email to choose a password, then sign in on the admin page.',
          }}
          columns={[
            {
              key: 'name',
              label: 'Staff member',
              primary: true,
              render: (who) => (
                <>
                  {who.name}
                  <br />
                  <span className="muted">{who.email}</span>
                </>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              render: (who) => (
                <Badge tone={STATUS[who.status].tone}>{STATUS[who.status].text}</Badge>
              ),
            },
            {
              key: 'permissions',
              label: 'Allowed',
              render: (who) =>
                countOf(who.permissions) ? `${countOf(who.permissions)} allowed` : 'None yet',
            },
            {
              key: 'actions',
              label: '',
              align: 'right',
              render: (who) => (
                <span className="team-actions">
                  <Button
                    size="sm"
                    variant="soft"
                    data-testid="staff-permissions"
                    onClick={() => {
                      setError('');
                      setEditing({ member: who, permissions: who.permissions });
                    }}
                  >
                    Permissions
                  </Button>
                  {who.status === 'expired' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        run('invite', async () =>
                          toast(emailNote(await adminApi.team.invite(who.id))),
                        )
                      }
                    >
                      Resend invite
                    </Button>
                  )}
                  {who.revoked ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      data-testid="staff-restore"
                      onClick={() =>
                        run('restore', () => adminApi.team.restore(who.id), 'Access given back')
                      }
                    >
                      Give access back
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      data-testid="staff-revoke"
                      onClick={() => revoke(who)}
                    >
                      Revoke
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    data-testid="staff-remove"
                    onClick={() => remove(who)}
                  >
                    Remove
                  </Button>
                </span>
              ),
            },
          ]}
        />
      </div>

      <Sheet
        open={!!adding}
        onClose={() => setAdding(null)}
        variant="drawer"
        title="Add staff"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAdding(null)}>
              Cancel
            </Button>
            <Button loading={busy === 'add'} onClick={add} data-testid="save-staff">
              Add and email login
            </Button>
          </>
        }
      >
        {adding && (
          <div className="form-grid">
            <Field
              label="Name"
              value={adding.name}
              maxLength={80}
              onChange={(event) => setAdding({ ...adding, name: event.target.value })}
            />
            <Field
              label="Email (they sign in with this)"
              type="email"
              value={adding.email}
              onChange={(event) => setAdding({ ...adding, email: event.target.value })}
              hint="We email them a link to choose their own password. It works for 48 hours."
            />
            <Field
              label="Phone"
              optional
              phone
              value={adding.phone}
              onChange={(event) => setAdding({ ...adding, phone: event.target.value })}
            />
            <p className="muted">After adding, you choose what they may do.</p>
            <ErrorMessage message={error} />
          </div>
        )}
      </Sheet>

      <Sheet
        open={!!editing}
        onClose={() => setEditing(null)}
        variant="drawer"
        title={editing ? `Permissions for ${editing.member.name}` : 'Permissions'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              loading={busy === 'perm'}
              onClick={savePermissions}
              data-testid="save-permissions"
            >
              Save permissions
            </Button>
          </>
        }
      >
        {editing && (
          <div className="perm-list">
            <p className="muted">
              Anything not switched on is hidden or refused. Changing something also lets the person
              see it. Payments, tax, the till, prescriptions and the team itself stay with you.
            </p>
            <div className="row" style={{ gap: 8 }}>
              <Button
                size="sm"
                variant="soft"
                onClick={() =>
                  setEditing({
                    ...editing,
                    permissions: [
                      ...hidden(editing.permissions),
                      ...areas.flatMap((area) =>
                        area.actions.map((action) => `${area.key}.${action}`),
                      ),
                    ],
                  })
                }
              >
                Allow everything
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setEditing({ ...editing, permissions: hidden(editing.permissions) })}
              >
                Clear all
              </Button>
            </div>
            {areas.map((area) => (
              <fieldset key={area.key} className="perm-area" data-area={area.key}>
                <legend>{area.label}</legend>
                {area.actions.map((action) => {
                  const permission = `${area.key}.${action}`;
                  return (
                    <div key={action} className="row between perm-row">
                      <span>{data.labels[action]}</span>
                      <Switch
                        label={`${area.label}: ${data.labels[action]}`}
                        checked={editing.permissions.includes(permission)}
                        onChange={(on) =>
                          setEditing({
                            ...editing,
                            permissions: toggle(editing.permissions, area, action, on),
                          })
                        }
                      />
                    </div>
                  );
                })}
              </fieldset>
            ))}
            <ErrorMessage message={error} />
          </div>
        )}
      </Sheet>
    </>
  );
}
