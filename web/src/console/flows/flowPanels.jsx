import React from 'react';
import { api } from '../lib/api.js';
import { fmt } from '../lib/format.js';
import { SideHead, failBox } from '../ui/dialogs.jsx';
import { panel } from '../ui/ui.js';

// the road of a requested store, as a flow chart in the side panel:
// requested → approved by the admins → contract signed → store built → live. Each box shows its state and the people in it.
const FLOW_STATE = {
  done: ['Done', 'ok', '✓'],
  now: ['In progress', 'soon', '●'],
  todo: ['Not yet', 'gray', '○'],
  bad: ['Stopped', 'bad', '✗'],
};

function Person({ one }) {
  const [, tone, mark] = FLOW_STATE[one.state];
  return (
    <div
      className="small"
      style={{ display: 'flex', gap: 8, lineHeight: 1.7 }}
      data-state={one.state}
    >
      <span className={tone === 'gray' ? 'muted' : tone} style={{ width: 14 }}>
        {mark}
      </span>
      <span style={{ flex: 1 }}>{one.who}</span>
      <span className="muted">
        {[one.at ? (one.state === 'todo' ? `emailed ${fmt(one.at)}` : fmt(one.at)) : '', one.note]
          .filter(Boolean)
          .join(' · ')}
      </span>
    </div>
  );
}

function Box({ item }) {
  const [label, tone] = FLOW_STATE[item.state];
  let border;
  if (item.state === 'now') border = '#d9a21b';
  if (item.state === 'bad') border = '#c0392b';
  return (
    <div
      className="card"
      style={{
        margin: 0,
        padding: '12px 14px',
        boxSizing: 'border-box',
        width: '100%',
        ...(border ? { borderColor: border } : {}),
      }}
      data-testid={`flow-${item.id}`}
      data-state={item.state}
    >
      <div className="row" style={{ marginBottom: 4 }}>
        <b>{item.title}</b>
        <span className="sp" />
        <span className={`pill ${tone}`}>{label}</span>
      </div>
      {item.note ? (
        <div className="small muted" style={{ marginBottom: 4 }}>
          {item.note}
        </div>
      ) : null}
      {item.people.map((one) => (
        <Person one={one} key={one.who + (one.at || '')} />
      ))}
    </div>
  );
}

// the side panel with a flow chart: `url` answers { store, boxes }
async function flowPanel(url, title, intro) {
  let data;
  try {
    data = await api('GET', url);
  } catch (error) {
    await failBox(error);
    return;
  }
  await panel((close) => (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>{`${title}: ${data.store}`}</h2>
      </SideHead>
      <p className="muted" style={{ marginTop: 0 }}>
        {intro}
      </p>
      <div data-testid="flow-chart">
        {data.boxes.map((item, index) => (
          <React.Fragment key={item.id}>
            {index ? (
              // the arrow between two boxes: solid when the step before is finished
              <div
                className={data.boxes[index - 1].state === 'done' ? 'ok' : 'muted'}
                style={{ textAlign: 'center', lineHeight: 1, margin: '2px 0', fontSize: 18 }}
                aria-hidden="true"
              >
                ↓
              </div>
            ) : null}
            <Box item={item} />
          </React.Fragment>
        ))}
      </div>
    </>
  ));
}
export const storeFlowPanel = (value) =>
  flowPanel(
    `/api/approvals/${value.id}/workflow`,
    'Workflow',
    'From the request to a live store. The store is built only after the admins approve and everyone has signed the contract.',
  );
// a change of sales partner: `done` is the number of a finished handover in the contract's history (omit for the one waiting)
export const handoverFlowPanel = (slug, done) =>
  flowPanel(
    `/api/contracts/${slug}/handover-workflow${done === undefined ? '' : `?done=${done}`}`,
    'Handover',
    'The store changes hands when the partner giving it up, the partner taking it and every admin have agreed. They can sign in any order.',
  );
