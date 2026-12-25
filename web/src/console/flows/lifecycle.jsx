// Store life-cycle actions: renew, update, roll back, copy photos, new password, switch off, go live, start.
import React, { useState } from 'react';
import { act } from '../lib/act.js';
import { api } from '../lib/api.js';
import { doJob } from '../lib/jobs.js';
import { fmt, fmtDay, plural } from '../lib/format.js';
import { go } from '../lib/usePage.jsx';
import { baseOf, forget, loadCustomers, meta, refresh, useStore } from '../state/store.js';
import Field, { Radio } from '../ui/Field.jsx';
import { confirmBox, failBox, showSecret, SideHead } from '../ui/dialogs.jsx';
import { panel, toast } from '../ui/ui.js';

export async function renewFlow(med, months) {
  try {
    const data = await api('POST', `/api/customers/${med.slug}/preview`, {
      action: 'extend',
      months,
    });
    if (
      !(await confirmBox(
        `Add ${plural(months, 'month')} to ${med.name}?`,
        `It will be valid until ${fmt(data.after.expiresAt)}${data.before.active ? ', counted from the current end date so no days are lost.' : ', counted from today.'}`,
        `Add ${plural(months, 'month')}`,
      ))
    )
      return;
    await act(
      () => doJob('POST', `/api/customers/${med.slug}/extend`, { months }),
      `${med.name} renewed`,
      med.slug,
    );
  } catch (error) {
    await failBox(error);
  }
}

export async function updateFlow(customer) {
  if (
    !(await confirmBox(
      `Update ${customer.name}?`,
      (customer.live
        ? 'The database is updated and the latest version of the shop is published. Nothing is deleted.'
        : 'The database is updated and the shop is prepared. Nothing goes online.') +
        (customer.driver === 'pg'
          ? ' This store uses Postgres: the Console does not back up or roll back a Postgres database. If you want to be able to go back, make a backup in Neon (or your own Postgres) before you update.'
          : ''),
      'Update now',
    ))
  )
    return;
  await act(
    () => doJob('POST', `/api/customers/${customer.slug}/update`, {}),
    `${customer.name} is up to date`,
    customer.slug,
  );
}

// A Postgres store: the Console rolls back the shop only. Says where the data is and to what time to restore it by hand.
function NeonRestoreNote({ result }) {
  const item = result.where || {};
  const when = item.at
    ? `${new Date(item.at).toLocaleString()} your time (${item.at.slice(0, 16).replace('T', ' ')} UTC)`
    : fmtDay(result.at);
  return (
    <div className="notice" data-testid="rollback-pg-note">
      <b>The database is not rolled back by the Console. </b>
      {item.project
        ? `To restore the data, open Neon, project "${item.project}"${item.branchName ? `, branch "${item.branchName}"` : ''}, and restore to just before the update: ${when}. The database of this store is "${item.database}".`
        : `To restore the data, restore your Postgres database to just before the update: ${when}.`}
      {item.project
        ? " Careful: Neon restores a whole branch, and this branch holds the databases of every store in the project, so restoring it rolls all of them back. To bring back only this store, restore into a new branch and copy this store's database over."
        : ''}
    </div>
  );
}
export { NeonRestoreNote };

function RollbackPanel({ customer, close }) {
  const { rollback } = customer;
  const [database, setDatabase] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const text = database
      ? `The shop goes back to version ${rollback.fromVersion || 'before the update'} AND the database goes back to how it was at ${fmtDay(rollback.at)}. Every order, customer and change since then is lost. This cannot be undone from here.`
      : `The shop goes back to version ${rollback.fromVersion || 'before the update'}. Orders, customers and everything else are kept.`;
    if (!(await confirmBox(`Roll back ${customer.name}?`, text, 'Roll back'))) return;
    setBusy(true);
    close(true);
    await act(
      () => doJob('POST', `/api/customers/${customer.slug}/rollback`, { database }),
      `${customer.name} is back on ${rollback.fromVersion ? `v${rollback.fromVersion}` : 'the previous version'}`,
      customer.slug,
    );
  };
  return (
    <>
      <SideHead close={close}>
        <h2>{customer.name}: roll back</h2>
      </SideHead>
      <div className="muted small">
        Undo the last update ({rollback.fromVersion ? `v${rollback.fromVersion} → ` : ''}
        {rollback.toVersion ? `v${rollback.toVersion}` : 'latest'}, {fmtDay(rollback.at)}). Only the
        last update can be rolled back, and once you do, there is nothing further back to go to.
      </div>
      <div className="notice">
        Rolling back puts the previous version of the shop online. Everything shoppers and staff did
        since stays as it is.
      </div>
      {rollback.driver === 'pg' ? <NeonRestoreNote result={rollback} /> : null}
      <label className="opt" style={rollback.canRestoreDatabase ? {} : { opacity: 0.55 }}>
        <input
          type="checkbox"
          disabled={!rollback.canRestoreDatabase}
          data-testid="rollback-database"
          checked={database}
          onChange={(event) => setDatabase(event.target.checked)}
        />
        <span>
          <b>Also restore the database to before the update</b>
          <span className="muted">
            {rollback.canRestoreDatabase
              ? 'Only if the update broke the data. Orders, customers, subscription renewals and all changes made since the update are lost.'
              : rollback.driver === 'pg'
                ? 'Not available for a Postgres store: restore the data yourself (see the note above).'
                : 'Not available for this store: the database state before the update was not noted.'}
          </span>
        </span>
      </label>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close(false)}>
          Cancel
        </button>
        <button type="button" className="btn d" disabled={busy} onClick={run}>
          Roll back
        </button>
      </div>
    </>
  );
}
// Back to how the store was before its last update. Only the last update can be rolled back.
export async function rollbackFlow(customer) {
  if (!customer.rollback) return;
  await panel((close) => <RollbackPanel customer={customer} close={close} />);
}

export async function copyPhotosFlow(med) {
  if (
    !(await confirmBox(
      'Copy photos to live storage again?',
      `Every photo and file ${med.name} uses is copied from the practice copy on this computer to the live photo storage. Files already there are replaced by the same file. Nothing is deleted.`,
      'Copy now',
    ))
  )
    return;
  await act(
    () => doJob('POST', `/api/customers/${med.slug}/copy-photos`, {}),
    'Photos copied to the live storage',
    med.slug,
  );
}

export async function resetFlow(customer) {
  if (
    !(await confirmBox(
      'Make a new admin password?',
      `The current password for ${customer.adminEmail} stops working. The new one is shown once, so be ready to send it to the customer.`,
      'Make new password',
    ))
  )
    return;
  try {
    const job = await doJob('POST', `/api/customers/${customer.slug}/reset-password`, {});
    await showSecret(
      'New admin password',
      'Shown only now. Send it to the customer and ask them to change it after signing in.',
      `Login:    ${job.email}\nPassword: ${job.password}${baseOf(customer) ? `\nAdmin:    ${baseOf(customer)}/admin` : ''}`,
    );
  } catch (error) {
    await failBox(error);
  }
}

export async function switchOffFlow(med) {
  if (
    await confirmBox(
      `Switch off ${med.name}?`,
      'Shoppers see a friendly "We\'ll be right back" page and the admin cannot sign in. Nothing is deleted. Renew at any time to switch it back on.',
      'Switch off now',
      true,
    )
  )
    await act(
      () => doJob('POST', `/api/customers/${med.slug}/expire`, {}),
      `${med.name} switched off`,
      med.slug,
    );
}

// Where a Postgres store's database comes from: made on Neon for the store (when Setup has the Neon key), or a connection
// string pasted by hand. `value` is `{neon, url}`; `onChange` gets the new one.
export function PgSource({ value, onChange }) {
  useStore();
  const st = meta.settings;
  const ready = !!(st.neonKeySet && st.neonProject);
  const [name] = useState(`pgsrc-${Math.random().toString(36).slice(2, 7)}`);
  const neon = ready ? value.neon !== false : false;
  const urlBox = (
    <Field label="Postgres connection string">
      <input
        placeholder="postgres://user:password@host/database"
        autoComplete="off"
        spellCheck={false}
        value={value.url || ''}
        onChange={(event) => onChange({ ...value, url: event.target.value })}
      />
      <small>
        From Neon or your Postgres host. Kept only on this computer and on the store&apos;s server.
      </small>
    </Field>
  );
  if (!ready)
    return (
      <div className="form">
        {urlBox}
        <small className="muted">
          Tip: save a Neon API key and project name in Setup and the Console can create this
          database for you.
        </small>
      </div>
    );
  return (
    <div className="form">
      <div className="choice">
        <Radio
          name={name}
          value="neon"
          title="Create it on Neon for me"
          desc={`A new database for this store in your Neon project "${st.neonProject}", with the tables set up.`}
          checked={neon}
          onChange={() => onChange({ ...value, neon: true })}
        />
        <Radio
          name={name}
          value="url"
          title="I have a connection string"
          desc="Use a database you made yourself."
          checked={!neon}
          onChange={() => onChange({ ...value, neon: false })}
        />
      </div>
      {neon ? null : urlBox}
    </div>
  );
}

function GoLivePanel({ med, close }) {
  const [to, setTo] = useState('d1');
  const [pg, setPg] = useState({ neon: undefined, url: '' });
  return (
    <>
      <SideHead close={close}>
        <h2>Make {med.name} live?</h2>
      </SideHead>
      <div className="muted">
        This moves the practice store online so customers can really use it. Where should its data
        be kept?
      </div>
      <div className="choice">
        <Radio
          name="golive-db"
          value="d1"
          title="Cloudflare D1"
          desc="Simplest. A database is created for you on Cloudflare."
          checked={to === 'd1'}
          onChange={() => setTo('d1')}
        />
        <Radio
          name="golive-db"
          value="pg"
          title="Postgres"
          desc="Your own Postgres database, for example on Neon."
          checked={to === 'pg'}
          onChange={() => setTo('pg')}
        />
      </div>
      {to === 'pg' ? (
        <div style={{ marginLeft: 22 }}>
          <PgSource value={pg} onChange={setPg} />
        </div>
      ) : null}
      <ul className="small" style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4 }}>
        <li>
          Copies everything: products, photos, orders, customers, settings and the admin account
          (same password).
        </li>
        <li>Sends its settings and keys, then publishes the shop.</li>
        <li>
          Retires the practice copy: it stays on this computer, untouched, but is no longer used.
        </li>
      </ul>
      <div className="notice warn">
        Cloudflare must be connected (Setup). It takes a few minutes. If anything fails, the
        practice store stays as it was. A Postgres database must be empty or new: anything in it is
        replaced.
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close(false)}>
          Cancel
        </button>
        <button
          type="button"
          className="btn p"
          onClick={() => {
            if (to === 'pg' && !pg.neon && pg.neon !== undefined && !pg.url.trim()) {
              toast('Paste the Postgres connection string.', 'bad');
              return;
            }
            close({ to, ...pg });
          }}
        >
          Make it live
        </button>
      </div>
    </>
  );
}
export async function goLiveFlow(med) {
  const chosen = await panel((close) => <GoLivePanel med={med} close={close} />);
  if (!chosen) return;
  const url = (chosen.url || '').trim();
  try {
    const job = await doJob('POST', `/api/customers/${med.slug}/go-live`, {
      to: chosen.to,
      databaseUrl: url,
      neon:
        chosen.to === 'pg' && chosen.neon !== false && !url
          ? true
          : chosen.to === 'pg' && !!chosen.neon,
    });
    toast(`${med.name} is live${job?.url ? ` at ${job.url}` : ''}`);
    forget(med.slug);
    await loadCustomers();
    go(`store/${med.slug}`);
    refresh();
  } catch (error) {
    await failBox(error);
    await loadCustomers();
    refresh();
  }
}

export async function startFlow(med) {
  await act(
    () => doJob('POST', `/api/customers/${med.slug}/start`, {}),
    `${med.name} is running on this computer`,
  );
}
