// Per-store actions that open a log or a delete panel, and the list of commands for a store (menus and the search palette).
import React, { useEffect, useRef, useState } from 'react';
import { act } from '../lib/act.js';
import { api } from '../lib/api.js';
import { doJob } from '../lib/jobs.js';
import { plural } from '../lib/format.js';
import { go } from '../lib/usePage.jsx';
import { baseOf, forget, loadCustomers, meta } from '../state/store.js';
import { confirmBox, copyText, SideHead } from '../ui/dialogs.jsx';
import { panel, toast } from '../ui/ui.js';
import {
  goLiveFlow,
  renewFlow,
  resetFlow,
  rollbackFlow,
  startFlow,
  updateFlow,
} from './lifecycle.jsx';
import { stopFlow } from './settingsFlows.jsx';

const isStack = (line) => /^\s+at /.test(line);
const isErr = (line) =>
  !isStack(line) && /\[error\]|✘|\b\w*Error:|exception|ERR_|the store stopped| 5\d\d /i.test(line);
const isWarn = (line) =>
  !isStack(line) && /\[warn\]|▲|\b4\d\d\b.*Not Found|\b4\d\d \d+ms/i.test(line);

// Live log of a store running on this computer: API calls, warnings and errors (errors stand out).
function LogPanel({ customer, close }) {
  const [lines, setLines] = useState([]);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [copied, setCopied] = useState(false);
  const box = useRef(null);
  const stick = useRef(true);
  useEffect(() => {
    const poll = async () => {
      try {
        setLines((await api('GET', `/api/customers/${customer.slug}/local-log`)).lines);
      } catch {
        /* console closing */
      }
    };
    poll();
    const timer = setInterval(poll, meta.polling?.storeLog || 15000);
    return () => clearInterval(timer);
  }, [customer.slug]);
  const shown = onlyErrors
    ? lines.filter((line) => isErr(line) || isWarn(line) || isStack(line))
    : lines;
  useEffect(() => {
    if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [shown.length]);
  const emptyText = customer.local
    ? onlyErrors
      ? 'No errors so far.'
      : 'Nothing yet. Use the shop and the activity appears here.'
    : 'Start the store on this computer to see its log.';
  const kind = (line) => {
    if (isErr(line)) return 'le';
    if (isWarn(line)) return 'lw';
    return isStack(line) ? 'ls' : '';
  };
  return (
    <>
      <SideHead close={close}>
        <h2>{customer.name}: log</h2>
      </SideHead>
      <div className="muted small">
        What the store prints while it runs on this computer. Every error is listed with the page
        that caused it. The same lines also appear in the window where the Console runs.
      </div>
      <div className="row">
        <label className="row small" style={{ gap: 6, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={onlyErrors}
            onChange={(event) => setOnlyErrors(event.target.checked)}
          />
          Errors and warnings only
        </label>
        <button
          type="button"
          className="btn"
          style={{ marginLeft: 'auto' }}
          onClick={async () => {
            await copyText(lines.join('\n'));
            setCopied(true);
          }}
        >
          {copied ? 'Copied ✓' : 'Copy'}
        </button>
      </div>
      <div
        className="logbox"
        ref={box}
        onScroll={(event) => {
          const { target } = event;
          stick.current = target.scrollTop + target.clientHeight >= target.scrollHeight - 24;
        }}
      >
        {shown.length ? (
          shown.map((line, index) => (
            // eslint-disable-next-line react/no-array-index-key
            <div key={index} className={kind(line)}>
              {line}
            </div>
          ))
        ) : (
          <div className="muted">{emptyText}</div>
        )}
      </div>
    </>
  );
}
export const logFlow = (customer) =>
  panel((close) => <LogPanel customer={customer} close={close} />);

// Delete a store and everything the Console made for it (asks for the store name first).
function DeletePanel({ med, plan, close }) {
  const [typed, setTyped] = useState('');
  const [force, setForce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState(null);
  const ready = typed.trim().toLowerCase() === med.name.toLowerCase();
  const run = async () => {
    setBusy(true);
    setFailed(false);
    setProgress('Starting…');
    try {
      await doJob(
        'POST',
        `/api/customers/${med.slug}/delete`,
        { confirm: typed, force },
        setProgress,
      );
      toast(`${med.name} deleted`);
      close(true);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <>
      <SideHead close={close}>
        <h2>Delete {med.name}?</h2>
      </SideHead>
      <div className="notice warn">
        This cannot be undone. Everything below is permanently deleted.
      </div>
      <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
        {plan.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <div className="muted small">{plan.keeps.join(' ')}</div>
      <label className="field">
        <span>Type &quot;{med.name}&quot; to confirm</span>
        <input
          type="text"
          placeholder={med.name}
          autoComplete="off"
          value={typed}
          disabled={busy}
          onChange={(event) => setTyped(event.target.value)}
        />
      </label>
      {failed ? (
        <label
          className="small"
          style={{
            gap: 8,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'flex-start',
            whiteSpace: 'normal',
            lineHeight: 1.4,
          }}
        >
          <input
            type="checkbox"
            checked={force}
            onChange={(event) => setForce(event.target.checked)}
          />
          Remove from this list anyway (anything left online must then be removed in Cloudflare by
          hand)
        </label>
      ) : null}
      {progress === null ? null : (
        <div className="logbox" style={{ height: 320 }}>
          {progress}
        </div>
      )}
      {failed ? (
        <div className="notice bad" style={{ whiteSpace: 'pre-wrap' }}>
          Not everything was deleted. The log above shows what failed and why.
        </div>
      ) : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close(false)}>
          Cancel
        </button>
        <button type="button" className="btn d" disabled={!ready || busy} onClick={run}>
          {busy ? 'Deleting…' : failed ? 'Try again' : 'Delete everything'}
        </button>
      </div>
    </>
  );
}
export async function deleteFlow(med) {
  const plan = await api('GET', `/api/customers/${med.slug}/delete-plan`);
  const done = await panel((close) => <DeletePanel med={med} plan={plan} close={close} />);
  if (done) {
    forget(med.slug);
    await loadCustomers();
    go('');
  }
}

export async function updateAllFlow() {
  if (
    !(await confirmBox(
      'Update all stores?',
      "Each store's database is updated and the latest version of the shop is published. Nothing is deleted and shoppers are not interrupted.",
      'Update all',
    ))
  )
    return;
  await act(() => doJob('POST', '/api/update-all'), 'All stores updated');
}

// The actions for one store: the "…" menu on its overview row and the search palette (`full` lists more).
export function storeCommands(customer, full) {
  const out = [];
  out.push({ label: 'Renew 12 months', run: () => renewFlow(customer, 12) });
  if (full)
    for (const item of [1, 3, 6])
      out.push({ label: `Renew ${plural(item, 'month')}`, run: () => renewFlow(customer, item) });
  out.push({ label: 'Update this store', run: () => updateFlow(customer) });
  if (customer.live && customer.rollback)
    out.push({ label: 'Roll back the last update…', run: () => rollbackFlow(customer) });
  if (!customer.live) out.push({ label: 'View log', run: () => logFlow(customer) });
  if (!customer.live && !meta.cloud)
    out.push(
      customer.local
        ? { label: 'Stop running on this computer', run: () => stopFlow(customer) }
        : { label: 'Start on this computer', run: () => startFlow(customer) },
    );
  out.push({ label: 'Delete this store…', run: () => deleteFlow(customer) });
  if (baseOf(customer))
    out.push({ label: 'Open shop and admin side by side', run: () => go(`view/${customer.slug}`) });
  if (full && baseOf(customer)) {
    out.push({
      label: 'Open shop in a new tab',
      run: () => window.open(baseOf(customer), '_blank'),
    });
    out.push({
      label: 'Open admin in a new tab',
      run: () => window.open(`${baseOf(customer)}/admin`, '_blank'),
    });
  }
  if (!customer.live)
    out.push({
      label: 'Make this store live (move to Cloudflare)',
      run: () => goLiveFlow(customer),
    });
  if (customer.live)
    out.push({
      label: 'Own address and human verification',
      run: () => go(`store/${customer.slug}/address`),
    });
  out.push({ label: 'Make a new admin password', run: () => resetFlow(customer) });
  if (full) out.push({ label: 'Manage', run: () => go(`store/${customer.slug}`) });
  return out;
}
