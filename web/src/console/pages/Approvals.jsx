import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { fmt } from '../lib/format.js';
import { track } from '../lib/jobs.js';
import { isApprover, loadCustomers, meta, refreshWaiting } from '../state/store.js';
import { storeFlowPanel } from '../flows/flowPanels.jsx';
import Field from '../ui/Field.jsx';
import { SideHead, confirmBox, failBox } from '../ui/dialogs.jsx';
import { ShowMore, PAGE } from '../ui/Listing.jsx';
import { panel, toast } from '../ui/ui.js';

// what sales partners asked for, and who has said yes. Laid out like an inbox: tabs say what needs doing, each request is one row
// with its own Approve and Reject buttons, a click opens the details, the keys J K A R Enter work, and the list updates by itself
// without jumping.
const APPROVAL = {
  pending: ['Waiting for approval', 'soon'],
  approved: ['Approved', 'info'],
  running: ['Running', 'info'],
  done: ['Done', 'ok'],
  failed: ['Did not work', 'bad'],
  rejected: ['Rejected', 'bad'],
  cancelled: ['Cancelled', 'gray'],
};
// the little symbol in front of each request, by what it does
const APPROVAL_ICON = {
  stop: '■',
  'stop-all': '■',
  start: '▶',
  update: '↑',
  'update-all': '↑',
  rollback: '↶',
  onboard: '+',
  expire: '⏻',
  extend: '+',
  set: '◷',
  'go-live': '●',
};
const OLD_AFTER_MS = 24 * 3600 * 1000; // a request that has waited this long is marked
const REASONS = ['Not now', 'Wrong store', 'Needs more detail', 'Not allowed by contract'];

const ago = (iso) => {
  const max = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (max < 60) return 'just now';
  if (max < 3600) return `${Math.floor(max / 60)} min ago`;
  if (max < 86400) return `${Math.floor(max / 3600)} h ago`;
  const floor = Math.floor(max / 86400);
  return floor === 1 ? 'yesterday' : `${floor} days ago`;
};
// which tab a request belongs in. Admins and the owner decide; sales partners follow.
function tabOf(value, manager) {
  if (value.status === 'pending') return manager ? 'waiting' : value.canVote ? 'needs' : 'waiting';
  if (value.status === 'approved' || value.status === 'running') return 'progress';
  return 'history';
}
const tabsFor = (manager) =>
  manager
    ? [
        ['waiting', 'Waiting'],
        ['progress', 'In progress'],
        ['history', 'History'],
      ]
    : [
        ['needs', 'Needs you'],
        ['waiting', 'Waiting for others'],
        ['progress', 'In progress'],
        ['history', 'History'],
      ];
const nice = (key) =>
  String(key)
    .replace(/[_-]+/g, ' ')
    .replace(/^./, (item) => item.toUpperCase());
const whatOf = (value) =>
  value.details
    .slice(0, 3)
    .map(([key, other]) => `${nice(key)}: ${other}`)
    .join(' · ') + (value.details.length > 3 ? ` · +${value.details.length - 3} more` : '');

const boxOpen = () =>
  !!(document.getElementById('sidePanel')?.open || document.getElementById('dlg')?.open);

// the dots that show how many of the admins have approved
function Dots({ value }) {
  const max = Math.max(value.needed, 1);
  return (
    <span className="ap-dots" title={`${value.approvedBy} of ${max} approved`}>
      {Array.from({ length: Math.min(max, 8) }, (_, index) => (
        <i key={index} className={index < value.approvedBy ? 'on' : ''} />
      ))}
    </span>
  );
}

function Row({ value, selected, onOpen, act }) {
  const [label, tone] = APPROVAL[value.status] || [value.status, 'gray'];
  const old = value.status === 'pending' && Date.now() - new Date(value.at) > OLD_AFTER_MS;
  const rejected = value.votes.find((entry) => entry.vote === 'reject');
  const what = whatOf(value);
  const stop = (fn) => (event) => {
    event.stopPropagation();
    fn();
  };
  let status = <span className={`pill ${tone}`}>{label}</span>;
  if (value.status === 'pending') {
    let text = '';
    if (value.canVote) text = `${value.approvedBy} of ${value.needed} approved`;
    else if (value.waitingFor.length)
      text = `Waiting for ${value.waitingFor.length === 1 ? value.waitingFor[0] : `${value.waitingFor.length} admins`}`;
    status = (
      <span className="ap-prog">
        <Dots value={value} />
        {text}
      </span>
    );
  }
  return (
    <div
      className={`ap-row${selected ? ' sel' : ''}${value.risky ? ' risky' : ''}`}
      tabIndex={0}
      role="button"
      aria-label={`${value.title}. ${label}. Open details`}
      data-testid={`approval-${value.id}`}
      data-id={value.id}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target === event.currentTarget) onOpen();
      }}
    >
      <span className={`ap-ico ${value.risky ? 'risk' : ''}`} aria-hidden="true">
        {APPROVAL_ICON[value.action] || '•'}
      </span>
      <div className="ap-main">
        <div className="ap-title">
          {value.title}
          {value.risky && value.status === 'pending' ? (
            <span className="ap-risk" title="Hard to undo">
              Hard to undo
            </span>
          ) : null}
        </div>
        <div className="ap-meta">
          {`${value.mine ? 'You' : value.byName} · `}
          <span title={fmt(value.at)} className={old ? 'ap-old' : ''}>
            {ago(value.at)}
          </span>
          {old ? <span className="ap-old"> · waiting a long time</span> : null}
          {rejected ? ` · rejected by ${rejected.email}` : ''}
        </div>
        {what ? <div className="ap-what">{what}</div> : null}
        {value.note ? (
          <div className={`ap-note ${value.status === 'failed' ? 'bad' : ''}`}>{value.note}</div>
        ) : null}
      </div>
      <div className="ap-side">
        {status}
        <div className="ap-acts">
          {value.action === 'onboard' ? (
            <button
              type="button"
              className="btn s"
              data-testid={`flow-${value.id}`}
              onClick={stop(() => storeFlowPanel(value))}
            >
              Show workflow
            </button>
          ) : null}
          {value.jobId && value.status === 'running' ? (
            <button
              type="button"
              className="btn s"
              onClick={stop(() => track(value.jobId).catch(() => {}))}
            >
              Progress
            </button>
          ) : null}
          {value.canRun ? (
            <button type="button" className="btn p s" onClick={stop(() => act.run(value))}>
              Run now
            </button>
          ) : null}
          {value.canCancel ? (
            <button type="button" className="btn s" onClick={stop(() => act.cancel(value))}>
              Cancel
            </button>
          ) : null}
          {value.canVote ? (
            <button
              type="button"
              className="btn s d"
              data-testid={`reject-${value.id}`}
              onClick={stop(() => act.reject(value))}
            >
              Reject
            </button>
          ) : null}
          {value.canVote ? (
            <button
              type="button"
              className="btn s p"
              data-testid={`approve-${value.id}`}
              onClick={stop(() => act.vote(value, 'approve'))}
            >
              Approve
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
// the actions are set by the page, so the rows and the detail panel can call them
const act = {};

// the whole request: what it will change, who has to approve and who did, and every action
function Details({ value, close, rejecting }) {
  const [label, tone] = APPROVAL[value.status] || [value.status, 'gray'];
  const [asking, setAsking] = useState(!!rejecting);
  const [reason, setReason] = useState('');
  const who = (email) => (email === meta.me.email ? `${email} (you)` : email);
  const approvers = [
    ...value.votes.map((entry) => ({
      email: entry.email,
      vote: entry.vote,
      at: entry.at,
      note: entry.note,
    })),
    ...value.waitingFor.map((email) => ({ email, vote: '' })),
  ];
  const finalMark = () => {
    if (value.status === 'failed') return '!';
    return ['running', 'done'].includes(value.status) ? '✓' : '○';
  };
  let finalText = 'It happens when every admin has approved';
  if (value.status === 'done') finalText = 'Done';
  else if (value.status === 'running') finalText = 'Running now';
  else if (value.status === 'failed') finalText = 'Did not work';
  return (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>Request</h2>
      </SideHead>
      <div className="ap-d-head">
        <h3 style={{ margin: '0 0 6px', fontSize: '1.15rem' }}>{value.title}</h3>
        <span className={`pill ${tone}`}>{label}</span>
        {value.risky && value.status === 'pending' ? (
          <span className="ap-risk">Hard to undo</span>
        ) : null}
      </div>
      <p className="small muted" style={{ margin: '6px 0 14px' }}>
        {`Asked by ${value.mine ? 'you' : value.byName} ${ago(value.at)} (${fmt(value.at)})`}
        {value.store ? (
          <>
            {' · '}
            <Link to={`/store/${value.slug}`} onClick={() => close()}>
              {`Open ${value.store}`}
            </Link>
          </>
        ) : null}
      </p>
      {value.details.length ? (
        <div className="ap-d-box">
          <h4>What will change</h4>
          <dl className="ap-dl">
            {value.details.flatMap(([key, candidate]) => [
              <dt key={`k${key}`}>{nice(key)}</dt>,
              <dd key={`v${key}`}>{candidate}</dd>,
            ])}
          </dl>
        </div>
      ) : (
        <p className="small muted">
          This request has no settings to show: it just runs the action above.
        </p>
      )}
      <div className="ap-d-box">
        <h4>{`Approvals: ${value.approvedBy} of ${value.needed}`}</h4>
        <div className="ap-steps">
          <div className="ap-step done">
            <i>✓</i>
            <span>
              {`Asked by ${value.mine ? 'you' : value.byName}`}
              <small>{fmt(value.at)}</small>
            </span>
          </div>
          {approvers.map((approver) => {
            let state = '';
            let mark = '…';
            let text = `Waiting for ${who(approver.email)}`;
            if (approver.vote === 'approve') {
              state = 'done';
              mark = '✓';
              text = `${who(approver.email)} approved`;
            } else if (approver.vote === 'reject') {
              state = 'no';
              mark = '✗';
              text = `${who(approver.email)} rejected${approver.note ? `: “${approver.note}”` : ''}`;
            }
            return (
              <div className={`ap-step ${state}`} key={approver.email}>
                <i>{mark}</i>
                <span>
                  {text}
                  {approver.at ? <small>{fmt(approver.at)}</small> : null}
                </span>
              </div>
            );
          })}
          <div
            className={`ap-step ${['approved', 'running', 'done'].includes(value.status) ? 'done' : ''}`}
          >
            <i>{finalMark()}</i>
            <span>{finalText}</span>
          </div>
        </div>
      </div>
      {value.note ? (
        <div className={`notice ${value.status === 'failed' ? 'bad' : 'warn'}`}>{value.note}</div>
      ) : null}
      {asking ? (
        <div className="ap-reject">
          <Field label="Reason">
            <textarea
              rows={3}
              style={{ minHeight: 84, padding: '10px 14px', lineHeight: 1.5 }}
              placeholder="Why? The sales partner will see this (optional)"
              maxLength={300}
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <div className="ap-reasons">
            {REASONS.map((item) => (
              <button type="button" className="chip" key={item} onClick={() => setReason(item)}>
                {item}
              </button>
            ))}
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setAsking(false)}>
              Back
            </button>
            <button
              type="button"
              className="btn d"
              data-testid="reject-confirm"
              onClick={() => {
                close();
                act.vote(value, 'reject', reason);
              }}
            >
              Reject request
            </button>
          </div>
        </div>
      ) : null}
      <div
        className="row ap-d-acts"
        style={{ justifyContent: 'flex-end', marginTop: 14, flexWrap: 'wrap' }}
      >
        {value.jobId && ['running', 'done'].includes(value.status) ? (
          <button
            type="button"
            className="btn"
            onClick={() => {
              close();
              track(value.jobId).catch(() => {});
            }}
          >
            Show progress
          </button>
        ) : null}
        {value.canCancel ? (
          <button
            type="button"
            className="btn"
            onClick={() => {
              close();
              act.cancel(value);
            }}
          >
            Cancel request
          </button>
        ) : null}
        {value.canRun ? (
          <button
            type="button"
            className="btn p"
            onClick={() => {
              close();
              act.run(value);
            }}
          >
            Run now
          </button>
        ) : null}
        {value.canVote ? (
          <button
            type="button"
            className="btn d"
            data-testid="detail-reject"
            onClick={() => setAsking(true)}
          >
            Reject…
          </button>
        ) : null}
        {value.canVote ? (
          <button
            type="button"
            className="btn p"
            data-testid="detail-approve"
            onClick={() => {
              close();
              act.vote(value, 'approve');
            }}
          >
            Approve
          </button>
        ) : null}
      </div>
    </>
  );
}
const showDetails = (value, rejecting) =>
  panel((close) => <Details value={value} close={close} rejecting={rejecting} />);

function Empty({ tab, q, manager }) {
  const text = q.trim();
  let copy;
  if (text) copy = ['Nothing matches', `No request has “${text}” in it.`];
  else if (tab === 'needs')
    copy = [
      'You are all caught up',
      'When a sales partner asks for something, it appears here for you to approve.',
    ];
  else if (tab === 'waiting')
    copy = [
      'Nothing is waiting',
      manager
        ? 'When you change something that needs approval, it appears here.'
        : 'Requests that other admins still have to decide appear here.',
    ];
  else if (tab === 'progress')
    copy = ['Nothing is running', 'Approved requests appear here while they run.'];
  else copy = ['No history yet', 'Finished, rejected and cancelled requests are kept here.'];
  return (
    <div className="ap-empty" data-testid="ap-empty">
      <div className="ap-empty-mark">{tab === 'needs' && !text ? '✓' : '○'}</div>
      <b>{copy[0]}</b>
      <span className="muted">{copy[1]}</span>
    </div>
  );
}

const view = { tab: '', q: '' };

export default function Approvals() {
  const manager = !isApprover();
  const [rows, setRows] = useState(null);
  const [tab, setTab] = useState(view.tab);
  const [query, setQuery] = useState(view.q);
  const [sel, setSel] = useState(-1);
  const [limit, setLimit] = useState(PAGE);
  const sig = useRef('');
  const first = useRef(true);
  const rowsRef = useRef([]);

  // fetch the requests; draw only when something changed (so the page never jumps by itself)
  const load = useCallback(
    async (force) => {
      const { approvals } = await api('GET', '/api/approvals');
      const now = JSON.stringify(
        approvals.map((approval) => [
          approval.id,
          approval.status,
          approval.votes.length,
          approval.canVote,
          approval.note,
        ]),
      );
      if (!force && now === sig.current) return;
      sig.current = now;
      rowsRef.current = approvals;
      setRows(approvals);
      const tabs = tabsFor(manager).map(([key]) => key);
      const have = new Set(approvals.map((approval) => tabOf(approval, manager)));
      // open on the first tab that has something in it; keep the tab chosen before if it still exists
      setTab((was) => {
        const next =
          first.current || !tabs.includes(was) ? tabs.find((key) => have.has(key)) || tabs[0] : was;
        view.tab = next;
        return next;
      });
      first.current = false;
      refreshWaiting();
    },
    [manager],
  );
  useEffect(() => {
    load(true);
    const timer = setInterval(() => {
      // not while someone is reading the details or typing a reason, and not in a background tab
      if (document.hidden || boxOpen()) return;
      load(false);
    }, meta.polling?.approvals || 15000);
    return () => clearInterval(timer);
  }, [load]);

  const visible = (rows || [])
    .filter((row) => tabOf(row, manager) === tab)
    .filter((row) => {
      const text = query.trim().toLowerCase();
      return (
        !text ||
        `${row.title} ${row.store} ${row.byName} ${whatOf(row)}`.toLowerCase().includes(text)
      );
    })
    .sort(
      (left, right) =>
        tab === 'history'
          ? new Date(right.at) - new Date(left.at) // newest first
          : new Date(left.at) - new Date(right.at), // the one waiting longest first
    );
  const visibleRef = useRef([]);
  visibleRef.current = visible;
  const selRef = useRef(-1);
  selRef.current = sel;

  // put an updated request into the list at once (no waiting for the next refresh)
  const replace = (approval) => {
    const next = rowsRef.current.map((row) => (row.id === approval.id ? approval : row));
    rowsRef.current = next;
    sig.current = '';
    setRows(next);
  };
  act.vote = async (value, other, note = '') => {
    try {
      const { approval } = await api('POST', `/api/approvals/${value.id}/vote`, {
        vote: other,
        note,
      });
      replace(approval);
      let message = 'Everyone approved.';
      if (other === 'reject') message = 'Rejected. It will not happen.';
      else if (approval.status === 'pending') message = 'Approved. Waiting for the others.';
      else if (approval.status === 'running') message = 'Everyone approved. It is running.';
      else if (approval.status === 'done') message = 'Everyone approved. Done.';
      toast(message);
      if (approval.status === 'running') track(approval.jobId).catch(() => {});
    } catch (error) {
      await failBox(error);
    }
    loadCustomers();
    // the next one that needs a decision is selected, so A A A works down the list
    setTimeout(() => {
      const next = visibleRef.current.findIndex((row) => row.canVote && row.status === 'pending');
      if (next >= 0) setSel(next);
    }, 0);
    refreshWaiting();
  };
  act.reject = async (value) => {
    await showDetails(value, true);
  };
  act.run = async (value) => {
    try {
      const { approval } = await api('POST', `/api/approvals/${value.id}/run`);
      if (approval.jobId) track(approval.jobId).catch(() => {});
      else if (approval.note) toast(approval.note, 'bad');
      replace(approval);
    } catch (error) {
      await failBox(error);
    }
    load(true);
  };
  act.cancel = async (value) => {
    if (!(await confirmBox('Cancel this request?', value.title, 'Cancel request', true))) return;
    try {
      await api('POST', `/api/approvals/${value.id}/cancel`);
    } catch (error) {
      await failBox(error);
    }
    load(true);
  };
  const approveAll = async (list) => {
    const ok = await confirmBox(
      `Approve all ${list.length} requests?`,
      list.map((item) => `• ${item.title}`).join('\n'),
      `Approve all ${list.length}`,
    );
    if (!ok) return;
    let done = 0;
    for (const item of list) {
      try {
        const { approval } = await api('POST', `/api/approvals/${item.id}/vote`, {
          vote: 'approve',
          note: '',
        });
        replace(approval);
        done += 1;
        if (approval.status === 'running') track(approval.jobId).catch(() => {});
      } catch (error) {
        await failBox(error);
        break;
      }
    }
    if (done)
      toast(done === list.length ? `Approved all ${done}.` : `Approved ${done} of ${list.length}.`);
    loadCustomers();
    refreshWaiting();
  };

  // J K move, A approve, R reject, Enter opens the details (only while no field is being typed in and no panel is open)
  useEffect(() => {
    const onKey = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (/^(input|textarea|select)$/i.test(event.target.tagName) || event.target.isContentEditable)
        return;
      if (boxOpen()) return;
      const list = visibleRef.current;
      if (!list.length) return;
      const key = event.key.toLowerCase();
      const at = selRef.current;
      if (key === 'j' || key === 'k') {
        const next = Math.max(
          0,
          Math.min(list.length - 1, at + (key === 'j' ? 1 : at < 0 ? 0 : -1)),
        );
        setSel(next);
        setTimeout(
          () => document.querySelectorAll('.ap-row')[next]?.scrollIntoView({ block: 'nearest' }),
          0,
        );
        event.preventDefault();
        return;
      }
      const row = list[at];
      if (!row) return;
      if (
        key === 'enter' &&
        event.target.tagName !== 'BUTTON' &&
        !event.target.classList?.contains('ap-row')
      )
        showDetails(row);
      else if (key === 'a' && row.canVote) act.vote(row, 'approve');
      else if (key === 'r' && row.canVote) act.reject(row);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!rows) return <div className="muted">Loading…</div>;
  const count = (key) => rows.filter((row) => tabOf(row, manager) === key).length;
  const needs = rows.filter((row) => row.canVote && row.status === 'pending');
  const oldest = needs.length
    ? needs.reduce((acc, need) => (new Date(need.at) < new Date(acc.at) ? need : acc))
    : null;
  let lead =
    'Nothing needs your decision. A sales partner’s change happens only after every admin approves it, and one rejection stops it.';
  if (manager)
    lead = 'Changes you ask for wait here until every admin approves them. Then they happen.';
  else if (needs.length)
    lead = `${needs.length} ${needs.length === 1 ? 'request needs' : 'requests need'} your decision.${
      ago(oldest.at) === 'just now'
        ? ''
        : ` The oldest has waited ${ago(oldest.at).replace(' ago', '')}.`
    }`;
  const shown = sel >= visible.length ? visible.length - 1 : sel;
  return (
    <>
      <div className="head">
        <div>
          <h1>{manager ? 'My requests' : 'Approvals'}</h1>
          <p className="lead" data-testid="ap-lead">
            {lead}
          </p>
        </div>
        <span className="sp" />
        <input
          type="search"
          className="ap-search"
          placeholder="Search requests"
          aria-label="Search requests"
          value={query}
          data-testid="approval-search"
          onChange={(event) => {
            view.q = event.target.value;
            setQuery(event.target.value);
            setSel(-1);
          }}
        />
      </div>
      <div className="ap-bar">
        <div className="ap-tabs" role="tablist">
          {tabsFor(manager).map(([key, text]) => (
            <button
              type="button"
              key={key}
              role="tab"
              aria-selected={tab === key}
              className={`ap-tab${tab === key ? ' on' : ''}`}
              data-testid={`ap-tab-${key}`}
              onClick={() => {
                view.tab = key;
                setTab(key);
                setSel(-1);
                setLimit(PAGE);
              }}
            >
              {text}
              {count(key) ? (
                <span className={`ap-n${key === 'needs' ? ' hot' : ''}`}>{count(key)}</span>
              ) : null}
            </button>
          ))}
        </div>
        <span className="sp" />
        {tab === 'needs' && needs.length > 1 ? (
          <button
            type="button"
            className="btn s"
            data-testid="approve-all"
            onClick={() => approveAll(needs)}
          >
            {`Approve all ${needs.length}`}
          </button>
        ) : null}
      </div>
      <div id="apList" className="ap-list">
        {visible.length ? (
          visible.slice(0, Math.max(limit, shown + 1)).map((row, index) => (
            <Row
              key={row.id}
              value={row}
              selected={shown === index}
              onOpen={() => {
                setSel(index);
                showDetails(row);
              }}
              act={act}
            />
          ))
        ) : (
          <Empty tab={tab} q={query} manager={manager} />
        )}
        <ShowMore
          left={visible.length - Math.max(limit, shown + 1)}
          onMore={() => setLimit(limit + PAGE)}
        />
      </div>
      {manager || !visible.length ? null : (
        <p className="ap-keys small muted">
          <span className="kbd">J</span> <span className="kbd">K</span> move{' '}
          <span className="kbd">A</span> approve <span className="kbd">R</span> reject{' '}
          <span className="kbd">Enter</span> details
        </p>
      )}
    </>
  );
}
