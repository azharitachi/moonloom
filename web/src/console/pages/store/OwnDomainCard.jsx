import React, { useState } from 'react';
import { api } from '../../lib/api.js';
import { doJob } from '../../lib/jobs.js';
import { usePage } from '../../lib/usePage.jsx';
import { loadCustomers, refresh } from '../../state/store.js';
import Field from '../../ui/Field.jsx';
import { confirmBox, failBox } from '../../ui/dialogs.jsx';
import { toast } from '../../ui/ui.js';

// A domain the customer owns (shop.theirbrand.com), on the Address tab.
const reload = async () => {
  await loadCustomers();
  refresh();
};

function Steps({ customer }) {
  const state = usePage(() =>
    api('GET', `/api/customers/${customer.slug}/own-domain`).catch(() => ({})),
  );
  const list = state.data?.steps;
  if (!list) return <div />;
  return (
    <div>
      <p style={{ margin: '12px 0 4px' }}>
        Tell the customer to add this at the company that manages their domain:
      </p>
      <ol data-testid="own-domain-steps">
        {list.steps.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
      {list.rootNote ? <div className="notice warn">{list.rootNote}</div> : null}
    </div>
  );
}

export default function OwnDomainCard({ customer }) {
  const state = customer.ownDomain;
  const [host, setHost] = useState('');
  if (!state)
    return (
      <div className="card" data-testid="own-domain">
        <h2>Customer&apos;s own domain</h2>
        <p className="muted" style={{ marginTop: -4 }}>
          For a name the customer already owns. We set it up here, show the one DNS record they must
          add, and email them when the store is live on it. The free certificate is included.
        </p>
        <div className="row">
          <div style={{ flex: 1, minWidth: 240 }}>
            <Field label="Customer's domain">
              <input
                placeholder="shop.theirbrand.com"
                autoComplete="off"
                spellCheck={false}
                data-testid="own-domain-host"
                value={host}
                onChange={(event) => setHost(event.target.value)}
              />
            </Field>
          </div>
          <button
            type="button"
            className="btn p"
            style={{ alignSelf: 'end' }}
            onClick={async () => {
              try {
                await doJob('POST', `/api/customers/${customer.slug}/own-domain`, { host });
                toast('Domain added. Now the customer adds one DNS record.');
              } catch (error) {
                await failBox(error);
              }
              await reload();
            }}
          >
            Add domain
          </button>
        </div>
      </div>
    );

  const live = state.status === 'live';
  const found =
    { false: 'The record is not visible yet.', true: 'The record is visible.' }[state.dns] || '';
  const now = state.cloudflare
    ? `Cloudflare: name ${state.cloudflare.name}, certificate ${state.cloudflare.certificate || 'not started'}.`
    : '';
  return (
    <div className="card" data-testid="own-domain">
      <h2>Customer&apos;s own domain</h2>
      {live ? (
        <div className="notice ok">
          Live at https://{state.host}. The store&apos;s links and emails use it.{' '}
          {state.emailed ? 'The customer was emailed.' : 'The customer was not emailed.'}
        </div>
      ) : (
        <div className="notice">
          Waiting for the customer to add the DNS record for {state.host}. We check every half hour
          for a week and email the customer when it works.
        </div>
      )}
      {live ? <div /> : <Steps customer={customer} />}
      {!live && state.checkedAt ? (
        <p className="small muted" data-testid="own-domain-status">
          Last checked {new Date(state.checkedAt).toLocaleString()}. {found} {now}{' '}
          {(state.problems || []).join(' ')}
        </p>
      ) : null}
      <div className="row" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="btn p"
          onClick={async () => {
            try {
              const out = await doJob(
                'POST',
                `/api/customers/${customer.slug}/own-domain-check`,
                {},
              );
              toast(out?.live ? `${state.host} is live` : 'Not live yet. Check the DNS record.');
            } catch (error) {
              await failBox(error);
            }
            await reload();
          }}
        >
          {live ? 'Check again' : 'Check now'}
        </button>
        {live ? null : (
          <button
            type="button"
            className="btn"
            onClick={async () => {
              try {
                await api('POST', `/api/customers/${customer.slug}/own-domain-email`, {});
                toast(`Steps emailed to ${customer.adminEmail}`);
              } catch (error) {
                await failBox(error);
              }
            }}
          >
            Email these steps to {customer.adminEmail}
          </button>
        )}
        <button
          type="button"
          className="btn"
          onClick={async () => {
            if (
              !(await confirmBox(
                `Remove ${state.host}?`,
                live
                  ? 'The store goes back to its first address and the customer’s domain stops showing it.'
                  : 'The setup for this domain is deleted. You can add it again later.',
                'Remove',
              ))
            )
              return;
            try {
              await doJob('POST', `/api/customers/${customer.slug}/own-domain-remove`, {});
              toast('Domain removed');
            } catch (error) {
              await failBox(error);
            }
            await reload();
          }}
        >
          Remove
        </button>
      </div>
    </div>
  );
}
