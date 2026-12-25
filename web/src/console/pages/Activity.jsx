import React, { useState } from 'react';
import { api } from '../lib/api.js';
import { fmt } from '../lib/format.js';
import { pending, usePage } from '../lib/usePage.jsx';
import { isApprover, refresh } from '../state/store.js';
import { SideHead, copyText } from '../ui/dialogs.jsx';
import { Avatar, Filters, PAGE, ShowMore, clock, dayLabel } from '../ui/Listing.jsx';
import { menu, panel } from '../ui/ui.js';

// every task, who ran it, when and how it went
const view = { store: '', person: '', status: '', tab: 'tasks', result: '' };
const AUD_RESULT = {
  ok: ['Done', 'ok'],
  approval: ['Sent for approval', 'info'],
  denied: ['Not allowed', 'bad'],
  failed: ['Failed', 'bad'],
};
const ACT_STATUS = {
  done: ['Done', 'ok'],
  failed: ['Failed', 'bad'],
  running: ['Running', 'info'],
  interrupted: ['Stopped part-way', 'soon'],
};

// a filter button that opens a small menu of what to narrow to
function Chip({ label, value, field, prefix, options, allLabel = 'All', onPick }) {
  return (
    <button
      type="button"
      className="btn s"
      data-testid={`${prefix}-${field}`}
      onClick={(event) =>
        menu(event.currentTarget, [
          {
            label: allLabel,
            run: () => {
              view[field] = '';
              onPick();
            },
          },
          ...options.map(([other, text]) => ({
            label: text,
            run: () => {
              view[field] = other;
              onPick();
            },
          })),
        ])
      }
    >
      {`${label}: ${value || 'all'} ▾`}
    </button>
  );
}

// owners and admins switch between the tasks and the audit trail (every change anyone made)
function Tabs({ onPick }) {
  if (!isApprover()) return null;
  return (
    <div className="tabs" style={{ marginBottom: 12 }}>
      {[
        ['tasks', 'Tasks'],
        ['audit', 'Audit trail'],
      ].map(([key, text]) => (
        <a
          key={key}
          href="#"
          className={view.tab === key ? 'on' : ''}
          data-testid={`activity-tab-${key}`}
          onClick={(event) => {
            event.preventDefault();
            view.tab = key;
            onPick();
          }}
        >
          {text}
        </a>
      ))}
    </div>
  );
}

function Audit({ again }) {
  const state = usePage(() => api('GET', '/api/audit?limit=1000'));
  const [find, setFind] = useState('');
  const [shownCount, setShownCount] = useState(PAGE);
  if (pending(state)) return pending(state);
  const { data } = state;
  const word = find.trim().toLowerCase();
  const base = data.entries.filter(
    (entry) =>
      (!view.store || entry.store === view.store) &&
      (!view.person || entry.by === view.person) &&
      (!word || `${entry.what} ${entry.by} ${entry.store || ''}`.toLowerCase().includes(word)),
  );
  const groups = [
    ['all', 'All'],
    ['denied', 'Not allowed', 'bad'],
    ['failed', 'Failed', 'bad'],
    ['approval', 'Sent for approval'],
    ['ok', 'Done'],
  ];
  const counts = Object.fromEntries(
    groups.map(([key]) => [
      key,
      base.filter((entry) => key === 'all' || entry.result === key).length,
    ]),
  );
  const result = view.result || 'all';
  const shown = base.filter((entry) => result === 'all' || entry.result === result);
  return (
    <>
      <div className="head">
        <div>
          <h1>Activity</h1>
          <p className="lead">
            Everything anyone changed in the Console, and every time something was refused: who,
            what, when and from where. Passwords and keys are never written down. The newest 3,000
            are kept.
          </p>
        </div>
        <span className="sp" />
        <button type="button" className="btn" onClick={refresh}>
          Refresh
        </button>
      </div>
      <Tabs onPick={again} />
      <div className="card bl-card">
        <Filters
          groups={groups}
          counts={counts}
          active={result}
          onPick={(key) => {
            view.result = key === 'all' ? '' : key;
            setShownCount(PAGE);
            again();
          }}
          find={find}
          onFind={(value) => {
            setFind(value);
            setShownCount(PAGE);
          }}
          placeholder="Search what was done"
          label="Result"
        />
        <div className="ls-menus">
          <Chip
            label="Person"
            value={view.person}
            field="person"
            prefix="audit"
            options={data.people.map((person) => [person, person])}
            onPick={again}
          />
          <Chip
            label="Store"
            value={view.store}
            field="store"
            prefix="audit"
            options={data.stores.map((store) => [store, store])}
            onPick={again}
          />
        </div>
        {shown.length ? (
          <div data-testid="audit-table">
            {shown.slice(0, shownCount).map((item, index, list) => {
              const [label, tone] = AUD_RESULT[item.result] || [item.result, 'gray'];
              const heading = dayLabel(item.at);
              const newDay = index === 0 || dayLabel(list[index - 1].at) !== heading;
              return (
                <React.Fragment key={`${item.at}-${index}`}>
                  {newDay ? <div className="ls-day">{heading}</div> : null}
                  <div className="ls-row">
                    <Avatar name={item.by} tone={tone === 'gray' ? '' : tone} />
                    <div className="ls-main">
                      <b>{item.what}</b>
                      <span className="muted small">
                        {`${item.by} (${item.role === 'manager' ? 'sales partner' : item.role})`}
                        {item.store ? ` · ${item.store}` : ''}
                        {item.ip ? ` · from ${item.ip}` : ''}
                      </span>
                      {item.details.length ? (
                        <span className="muted small">{item.details.slice(0, 4).join(' · ')}</span>
                      ) : null}
                      {item.error ? <span className="small err">{item.error}</span> : null}
                    </div>
                    <span className={`pill ${tone}`}>{label}</span>
                    <span className="ls-when">{clock(item.at)}</span>
                  </div>
                </React.Fragment>
              );
            })}
            <ShowMore
              left={shown.length - shownCount}
              onMore={() => setShownCount(shownCount + PAGE)}
            />
          </div>
        ) : (
          <p className="muted" style={{ margin: 16 }}>
            {data.entries.length
              ? 'Nothing matches this. Widen the filters above.'
              : 'Nothing has been changed yet. When someone changes a setting, runs a task, signs a contract or approves a request, it appears here.'}
          </p>
        )}
      </div>
    </>
  );
}

function Record({ data, close }) {
  const [copied, setCopied] = useState(false);
  const [label, tone] = ACT_STATUS[data.status] || [data.status, 'gray'];
  const text = [
    data.title,
    `Store: ${data.store || 'all'}`,
    `Who: ${data.who || 'the Console itself'}`,
    `Started: ${fmt(data.startedAt)}`,
    data.finishedAt ? `Finished: ${fmt(data.finishedAt)}` : '',
    `Result: ${label}`,
    data.error ? `\n${data.error}` : '',
    data.log ? `\n${data.log}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>{data.title}</h2>
      </SideHead>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <span className={`pill ${tone}`}>{label}</span>
        <span className="muted">{`${data.who || 'the Console itself'} · ${fmt(data.startedAt)}`}</span>
      </div>
      {data.status === 'interrupted' ? (
        <div className="notice warn">
          The Console stopped while this was running, so it never reported a result. Check the store
          before you run it again.
        </div>
      ) : null}
      {data.error ? (
        <div className="notice bad" style={{ whiteSpace: 'pre-wrap' }}>
          {data.error}
        </div>
      ) : null}
      <pre className="agreement-text" style={{ maxHeight: '55vh', overflow: 'auto' }}>
        {data.log || 'No log was kept for this task.'}
      </pre>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button
          type="button"
          className="btn"
          onClick={async () => {
            await copyText(text);
            setCopied(true);
          }}
        >
          {copied ? 'Copied ✓' : 'Copy'}
        </button>
        <button type="button" className="btn p" onClick={() => close()}>
          Close
        </button>
      </div>
    </>
  );
}
async function activityRecord(id) {
  const data = await api('GET', `/api/activity/${id}`);
  await panel((close) => <Record data={data} close={close} />);
}

function Tasks({ again }) {
  const state = usePage(() => api('GET', '/api/activity?limit=500'));
  const [find, setFind] = useState('');
  const [shownCount, setShownCount] = useState(PAGE);
  if (pending(state)) return pending(state);
  const { data } = state;
  const manager = !isApprover();
  const word = find.trim().toLowerCase();
  const base = data.tasks.filter(
    (task) =>
      (!view.store || task.store === view.store) &&
      (!view.person || task.by === view.person) &&
      (!word || `${task.title} ${task.store || ''} ${task.who || ''}`.toLowerCase().includes(word)),
  );
  const groups = [
    ['all', 'All'],
    ['failed', 'Failed', 'bad'],
    ['interrupted', 'Stopped part-way'],
    ['running', 'Running'],
    ['done', 'Done'],
  ];
  const counts = Object.fromEntries(
    groups.map(([key]) => [
      key,
      base.filter((task) => key === 'all' || task.status === key).length,
    ]),
  );
  const status = view.status || 'all';
  const shown = base.filter((task) => status === 'all' || task.status === status);
  return (
    <>
      <div className="head">
        <div>
          <h1>{manager ? 'My activity' : 'Activity'}</h1>
          <p className="lead">
            {manager
              ? 'The tasks you started, and how each one went.'
              : 'Every task run from the Console (updates, roll backs, new stores, payments), who ran it and how it went. The newest 500 are kept.'}
          </p>
        </div>
        <span className="sp" />
        <button type="button" className="btn" onClick={refresh}>
          Refresh
        </button>
      </div>
      <Tabs onPick={again} />
      <div className="card bl-card">
        <Filters
          groups={groups}
          counts={counts}
          active={status}
          onPick={(key) => {
            view.status = key === 'all' ? '' : key;
            setShownCount(PAGE);
            again();
          }}
          find={find}
          onFind={(value) => {
            setFind(value);
            setShownCount(PAGE);
          }}
          placeholder="Search tasks"
          label="Result"
        />
        <div className="ls-menus">
          <Chip
            label="Store"
            value={view.store}
            field="store"
            prefix="activity"
            allLabel="Everyone / all"
            options={data.stores.map((store) => [store, store])}
            onPick={again}
          />
          {manager ? null : (
            <Chip
              label="Person"
              value={view.person}
              field="person"
              prefix="activity"
              allLabel="Everyone / all"
              options={data.people.map((person) => [person, person])}
              onPick={again}
            />
          )}
        </div>
        {shown.length ? (
          <div data-testid="activity-table">
            {shown.slice(0, shownCount).map((item, index, list) => {
              const [label, tone] = ACT_STATUS[item.status] || [item.status, 'gray'];
              const heading = dayLabel(item.startedAt);
              const newDay = index === 0 || dayLabel(list[index - 1].startedAt) !== heading;
              return (
                <React.Fragment key={item.id}>
                  {newDay ? <div className="ls-day">{heading}</div> : null}
                  <div className="ls-row click" onClick={() => activityRecord(item.id)}>
                    <Avatar name={item.who || 'C'} tone={tone === 'gray' ? '' : tone} />
                    <div className="ls-main">
                      <b>{item.title}</b>
                      <span className="muted small">
                        {item.who || 'the Console itself'}
                        {item.store ? ` · ${item.store}` : ' · all stores'}
                      </span>
                    </div>
                    <span className={`pill ${tone}`}>{label}</span>
                    <span className="ls-when">{clock(item.startedAt)}</span>
                  </div>
                </React.Fragment>
              );
            })}
            <ShowMore
              left={shown.length - shownCount}
              onMore={() => setShownCount(shownCount + PAGE)}
            />
          </div>
        ) : (
          <p className="muted" style={{ margin: 16 }}>
            {data.tasks.length
              ? 'No task matches this. Widen the filters above.'
              : 'Nothing has run yet. When someone updates a store or starts any other task, it appears here.'}
          </p>
        )}
      </div>
    </>
  );
}

export default function Activity() {
  const [, setTick] = useState(0);
  const again = () => setTick((count) => count + 1); // the filter or tab changed: draw again
  if (view.tab === 'audit' && isApprover()) return <Audit again={again} />;
  return <Tasks again={again} />;
}
