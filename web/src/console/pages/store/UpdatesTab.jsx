import React from 'react';
import { act } from '../../lib/act.js';
import { doJob } from '../../lib/jobs.js';
import { fmtDay } from '../../lib/format.js';
import { meta } from '../../state/store.js';
import { copyPhotosFlow, goLiveFlow, rollbackFlow, updateFlow } from '../../flows/lifecycle.jsx';

export default function UpdatesTab({ customer, text }) {
  const { rollback } = customer;
  let schema = '–';
  if (text?.schema)
    schema = `${text.schema.latest || 'no updates yet'}${text.schema.pending ? ` · ${text.schema.pending} update${text.schema.pending === 1 ? '' : 's'} waiting` : ' · up to date'}`;
  let note;
  if (customer.live && rollback)
    note = (
      <div className="notice" style={{ margin: '14px 0' }}>
        <div>
          Last update: {rollback.fromVersion ? `v${rollback.fromVersion} → ` : ''}v
          {rollback.toVersion || meta.version}, {fmtDay(rollback.at)}. If something is wrong with it
          you can go back.
        </div>
        <button
          type="button"
          className="btn d"
          style={{ marginTop: 10 }}
          data-testid="rollback-open"
          onClick={() => rollbackFlow(customer)}
        >
          Roll back the last update…
        </button>
      </div>
    );
  else if (customer.lastRollback)
    note = (
      <div className="notice warn" style={{ margin: '14px 0' }}>
        Rolled back to{' '}
        {customer.lastRollback.to ? `v${customer.lastRollback.to}` : 'the previous version'} on{' '}
        {fmtDay(customer.lastRollback.at)}
        {customer.lastRollback.database ? ', with the database restored' : ''}. Update the store
        again when a fixed version is ready.
      </div>
    );
  return (
    <>
      {customer.live ? null : (
        <div className="card" style={{ borderColor: '#C9C7F2', background: '#FAFAFF' }}>
          <h2>Ready for customers?</h2>
          <p className="muted" style={{ marginTop: -4 }}>
            This is a practice store, so it only exists on this computer. Making it live creates its
            database online, copies everything across (products, photos, orders, customers, settings
            and the admin account), publishes it, and retires this practice copy.
          </p>
          <button type="button" className="btn p" onClick={() => goLiveFlow(customer)}>
            Make this store live
          </button>
        </div>
      )}
      <div className="card">
        <h2>Keep it up to date</h2>
        <dl className="kv">
          <dt>Last updated</dt>
          <dd>{fmtDay(customer.deployedAt)}</dd>
          <dt>Shop version</dt>
          <dd>{customer.version ? `v${customer.version}` : 'not published yet'}</dd>
          <dt>Latest version</dt>
          <dd>{`v${meta.version}`}</dd>
          <dt>Database</dt>
          <dd>{schema}</dd>
        </dl>
        {note}
        {customer.live && customer.needsUpdate ? (
          <div className="notice warn" style={{ margin: '14px 0' }}>
            A newer version of the shop is available for this store.
          </div>
        ) : (
          <div className="notice ok" style={{ margin: '14px 0' }}>
            {customer.live
              ? 'This store is on the latest version.'
              : 'Practice store: updates only prepare it on this computer.'}
          </div>
        )}
        <div className="row">
          <button type="button" className="btn p" onClick={() => updateFlow(customer)}>
            Update this store
          </button>
          {customer.live && customer.practiceRetired ? (
            <button
              type="button"
              className="btn"
              data-testid="copy-photos"
              onClick={() => copyPhotosFlow(customer)}
            >
              Copy photos again
            </button>
          ) : null}
          <button
            type="button"
            className="btn"
            onClick={() =>
              act(
                () => doJob('POST', `/api/customers/${customer.slug}/database`, {}),
                'Database is up to date',
              )
            }
          >
            Update the database only
          </button>
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>
          Updating changes the database structure and publishes the latest shop. No products, orders
          or customers are removed.
        </p>
      </div>
    </>
  );
}
