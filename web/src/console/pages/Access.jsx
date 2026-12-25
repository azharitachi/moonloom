import React, { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { pending, usePage } from '../lib/usePage.jsx';
import MobileTabs from '../ui/MobileTabs.jsx';
import { failBox } from '../ui/dialogs.jsx';
import { toast } from '../ui/ui.js';

let savedRole = '';

function Perms({ data, role, pick }) {
  const [saved, setSaved] = useState(data.perms[role]);
  const [want, setWant] = useState(data.perms[role]);
  // another tab (role) starts from what is saved for it
  useEffect(() => {
    setSaved(data.perms[role]);
    setWant(data.perms[role]);
  }, [role, data]);
  const dirty = JSON.stringify(want) !== JSON.stringify(saved);
  const { label } = data.roles.find((entry) => entry.role === role);
  const lead =
    role === 'admin'
      ? 'Choose what admins can do. A switched-off action is refused at once.'
      : 'Choose what sales partners can ask for. A switched-off action is refused at once. Everything they are allowed to do still waits until every admin approves it.';
  return (
    <>
      <div className="head">
        <div>
          <h1>Access</h1>
          <p className="lead">{lead}</p>
        </div>
        <span className="sp" />
        <button
          type="button"
          className="btn"
          data-testid="access-reset"
          onClick={() => setWant({ ...data.defaults })}
        >
          Allow everything
        </button>{' '}
        <button
          type="button"
          className="btn p"
          data-testid="access-save"
          disabled={!dirty}
          onClick={async () => {
            try {
              const response = await api('PUT', '/api/perms', { role, perms: want });
              data.perms[role] = response.perms;
              setSaved(response.perms);
              setWant(response.perms);
              toast(`Saved. It applies to ${label.toLowerCase()} straight away.`);
            } catch (error) {
              await failBox(error);
            }
          }}
        >
          Save changes
        </button>
      </div>
      <MobileTabs
        label="Role"
        items={data.roles.map((entry) => ({ key: entry.role, label: entry.label }))}
        active={role}
        onPick={pick}
      />
      <div className="tabs has-m" style={{ marginBottom: 12 }}>
        {data.roles.map((entry) => (
          <a
            key={entry.role}
            href="#"
            className={entry.role === role ? 'on' : ''}
            data-testid={`access-role-${entry.role}`}
            onClick={(event) => {
              event.preventDefault();
              pick(entry.role);
            }}
          >
            {entry.label}
          </a>
        ))}
      </div>
      {data.groups.map((group) => (
        <div className="card" key={group.group}>
          <h2>{group.group}</h2>
          {group.items.map((item) => (
            <label className="opt" style={{ margin: '8px 0' }} key={item.key}>
              <input
                type="checkbox"
                checked={!!want[item.key]}
                data-testid={`perm-${item.key}`}
                onChange={(event) => setWant({ ...want, [item.key]: event.target.checked })}
              />
              <span>
                <b>{item.label}</b>
                <span className="muted">{item.hint}</span>
              </span>
            </label>
          ))}
        </div>
      ))}
    </>
  );
}

// what each kind of person may do: the owner chooses for admins and for sales partners; an admin chooses for sales partners only
export default function Access() {
  const state = usePage(() => api('GET', '/api/perms'));
  const [asked, setAsked] = useState(savedRole);
  const wait = pending(state);
  if (wait) return wait;
  const { data } = state;
  const { roles } = data;
  const { role } = roles.find((entry) => entry.role === asked) || roles[roles.length - 1];
  return (
    <Perms
      data={data}
      role={role}
      pick={(next) => {
        savedRole = next;
        setAsked(next);
      }}
    />
  );
}
