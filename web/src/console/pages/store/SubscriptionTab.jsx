import React, { useState } from 'react';
import { act } from '../../lib/act.js';
import { api } from '../../lib/api.js';
import { fmt, fmtDay } from '../../lib/format.js';
import { doJob } from '../../lib/jobs.js';
import { usePage } from '../../lib/usePage.jsx';
import { deleteFlow } from '../../flows/storeFlows.jsx';
import { renewFlow, switchOffFlow } from '../../flows/lifecycle.jsx';
import {
  BranchesRow,
  FbrRow,
  InboxRow,
  IntegrationsRow,
  LimitsRow,
  PosRow,
  RxRow,
  SlotsRow,
  RestaurantRow,
  AppointmentsRow,
  TaxRow,
  TeamRow,
  WarehouseRow,
  WhatsappRow,
} from '../../flows/featureRows.jsx';
import Field, { IconWrap } from '../../ui/Field.jsx';
import { ThreadBar } from '../../ui/Moon.jsx';
import { confirmBox, failBox, SideHead } from '../../ui/dialogs.jsx';
import { panel } from '../../ui/ui.js';

const WHAT = {
  onboard: 'Set up',
  pos: 'Till',
  team: 'Team',
  warehouses: 'Warehouses',
  branches: 'Branches',
  integrations: 'Couriers and payments',
  extend: 'Renewed',
  set: 'Date set',
  expire: 'Switched off',
  support: 'Support contact',
};

// Choosing an end date is a small form, so it opens in the side panel.
function EndDatePanel({ med, close }) {
  const [day, setDay] = useState('');
  const save = async () => {
    if (!day) return;
    try {
      const data = await api('POST', `/api/customers/${med.slug}/preview`, {
        action: 'set',
        until: day,
      });
      if (
        !(await confirmBox(
          'Set the end date?',
          `${med.name} will be valid until ${fmt(data.after.expiresAt)}.`,
          'Set date',
        ))
      )
        return;
      close(true);
      await act(
        () => doJob('POST', `/api/customers/${med.slug}/set`, { until: day }),
        'End date saved',
        med.slug,
      );
    } catch (error) {
      await failBox(error);
    }
  };
  return (
    <>
      <SideHead close={close}>
        <h2>{med.name}: pick the end date</h2>
      </SideHead>
      <div className="muted small">
        Use this when you agreed a fixed date with the customer. The shop is valid until the end of
        that day. Renewing with the buttons adds time after the current end date instead.
      </div>
      <Field label="Valid until">
        <IconWrap name="calendar">
          <input type="date" value={day} onChange={(event) => setDay(event.target.value)} />
        </IconWrap>
      </Field>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close(false)}>
          Cancel
        </button>
        <button type="button" className="btn p" disabled={!day} onClick={save}>
          Set date
        </button>
      </div>
    </>
  );
}

function History({ med }) {
  const state = usePage(() => api('GET', `/api/customers/${med.slug}/history`), [med.slug]);
  if (state.error && !state.data) return <div className="small muted">Could not read.</div>;
  if (!state.data) return <span className="skel" />;
  const { history } = state.data;
  if (!history.length) return <div className="small muted">Nothing yet.</div>;
  return (
    <ol className="tl">
      {history.map((item) => (
        <li key={`${item.at}-${item.action}`}>
          <span className="tl-dot" />
          <div className="tl-main">
            <b>{WHAT[item.action] || item.action}</b>
            {item.expires_at ? (
              <span className="muted"> · valid until {fmtDay(item.expires_at)}</span>
            ) : null}
            {item.note ? <div className="small muted">{item.note}</div> : null}
          </div>
          <span className="tl-when small muted">{fmtDay(item.at)}</span>
        </li>
      ))}
    </ol>
  );
}

// The subscription tab: where the store stands (days left), renewing, what happened so far, the features and limits the plan
// gives, and the two things you rarely want (switch off, delete) kept apart at the bottom.
export default function SubscriptionTab({ med, status }) {
  const managed = status.ok && status.managed;
  return (
    <>
      {status.ok ? null : (
        <div className="notice warn">{`Could not read this store's database: ${status.error}`}</div>
      )}
      <div className="subgrid">
        <div className="subcol">
          <div className="card subhero" data-testid="subscription-status">
            {managed ? (
              <>
                <div className="row">
                  <div>
                    <div className="stat">
                      {status.active ? status.daysLeft : 0}{' '}
                      <small>
                        {status.active && status.daysLeft === 1 ? 'day left' : 'days left'}
                      </small>
                    </div>
                    <div className="muted" style={{ marginTop: 6 }}>
                      {status.active
                        ? `Valid until ${fmt(status.expiresAt)}`
                        : `Ended ${fmt(status.expiresAt)}`}
                    </div>
                  </div>
                  <span className="sp" />
                  {status.plan ? <span className="pill gray">{status.plan}</span> : null}
                </div>
                <div className="big-thread">
                  <ThreadBar status={status} />
                  <div className="ends">
                    <span>{`Started ${fmtDay(status.startedAt)}`}</span>
                    <span>{fmtDay(status.expiresAt)}</span>
                  </div>
                </div>
                {status.active ? null : (
                  <div className="notice bad" style={{ marginTop: 12 }}>
                    Shoppers see the &quot;back soon&quot; page and the admin cannot sign in until
                    you renew.
                  </div>
                )}
              </>
            ) : (
              <div className="muted">
                {status.ok
                  ? 'This store has no time limit. Renew to give it one.'
                  : 'The subscription cannot be read right now.'}
              </div>
            )}
            <div className="subhero-renew">
              <div>
                <b>Renew</b>
                <div className="muted small">
                  Time is added after the current end date, so renewing early never loses days.
                </div>
              </div>
              <div className="renew">
                {[
                  [1, 'month'],
                  [3, 'months'],
                  [6, 'months'],
                  [12, 'months'],
                ].map(([months, word]) => (
                  <button
                    type="button"
                    key={months}
                    className={`btn${months === 12 ? ' p' : ''}`}
                    onClick={() => renewFlow(med, months)}
                  >
                    <b>{`+${months}`}</b>
                    <span>{word}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn s g"
                onClick={() => panel((close) => <EndDatePanel med={med} close={close} />)}
              >
                Or pick the end date…
              </button>
            </div>
          </div>

          <div className="card">
            <h2>History</h2>
            <History med={med} />
          </div>

          <div className="card dz-card">
            <h2>Stop this store</h2>
            <div className="dz-row">
              <div>
                <b>Switch off</b>
                <div className="muted small">
                  Stops the shop and the admin straight away. Nothing is deleted.
                </div>
              </div>
              <button type="button" className="btn d" onClick={() => switchOffFlow(med)}>
                Switch off now…
              </button>
            </div>
            <div className="dz-row">
              <div>
                <b>Delete this store</b>
                <div className="muted small">
                  Removes the store and everything created for it: database, photos, published shop,
                  address and keys. Cannot be undone.
                </div>
              </div>
              <button type="button" className="btn d" onClick={() => deleteFlow(med)}>
                Delete store…
              </button>
            </div>
          </div>
        </div>
        {status.ok ? (
          <div className="subside" data-testid="subscription-features">
            <div className="card">
              <div className="row">
                <h2 style={{ margin: 0 }}>Features and limits</h2>
              </div>
              <p className="muted small" style={{ margin: '4px 0 0' }}>
                What this store&apos;s plan includes. Turning a feature off never deletes anything.
              </p>
              <div className="flist">
                <LimitsRow item={med} text={status} />
                <BranchesRow item={med} text={status} />
                {status.branches?.enabled ? <PosRow item={med} text={status} /> : null}
                <TeamRow item={med} text={status} />
                <TaxRow item={med} text={status} />
                {status.pos?.enabled && status.tax?.mode !== 'provincial' ? (
                  <FbrRow item={med} text={status} />
                ) : null}
                {status.branches?.enabled ? <WarehouseRow item={med} text={status} /> : null}
                <IntegrationsRow item={med} text={status} />
                <RxRow item={med} text={status} />
                <RestaurantRow item={med} text={status} />
                <AppointmentsRow item={med} text={status} />
                <SlotsRow item={med} text={status} />
                <WhatsappRow item={med} text={status} />
                <InboxRow item={med} text={status} />
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}
