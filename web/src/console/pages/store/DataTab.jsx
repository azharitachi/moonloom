import React, { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { forget, meta } from '../../state/store.js';
import Field from '../../ui/Field.jsx';
import Select from '../../ui/Select.jsx';
import { SideHead, copyText } from '../../ui/dialogs.jsx';
import { panel } from '../../ui/ui.js';

// Test data generator: a tab on each store that makes realistic test data for every feature, within the store's limits, and
// gives the logins back.
const GEN = { last: new Map(), job: new Map() };
const GEN_ICON = { pending: '○', running: '◔', done: '✓', failed: '✗', skipped: '–' };

function GenRow({ step }) {
  return (
    <li className={`gen-step ${step.status}`} data-step={step.id} data-status={step.status}>
      <span className="gen-ic">
        {step.status === 'running' ? <span className="spin" /> : GEN_ICON[step.status]}
      </span>
      <span className="gen-tx">
        <b>{step.label}</b>
        <span className="muted small">
          {step.note ? ` ${step.note}` : step.hint ? ` ${step.hint}` : ''}
        </span>
      </span>
    </li>
  );
}

// the logins people sign in with, and what was made
function GenResult({ response, inDrawer = false }) {
  const [copied, setCopied] = useState(false);
  const text = response.logins
    .map(
      (login) =>
        `${login.role.padEnd(16)} ${login.email}   ${login.password}   ${login.where}${login.note ? `   (${login.note})` : ''}`,
    )
    .join('\n');
  const made = Object.entries(response.made || {});
  return (
    <div className="card" data-testid="gen-result">
      <div className="row">
        <h2 style={{ margin: 0 }}>Last run</h2>
        <span className={`pill ${response.ok ? 'ok' : 'bad'}`}>
          {response.ok ? 'Finished' : 'Some steps failed'}
        </span>
        <span className="small muted">
          {`code ${response.tag}${response.plan?.profile ? `, ${response.plan.profile.label}` : ''}`}
        </span>
        <span className="sp" />
        <button
          type="button"
          className="btn"
          onClick={async () => {
            await copyText(text);
            setCopied(true);
          }}
        >
          {copied ? 'Copied ✓' : 'Copy all logins'}
        </button>
      </div>
      <h3>Logins</h3>
      <table className="gen-logins">
        <tbody>
          <tr>
            <th>Who</th>
            <th>Sign in with</th>
          </tr>
          {response.logins.map((login) => (
            <tr key={login.role + login.email}>
              <td>
                <b>{login.role}</b>
                {login.note ? <div className="small muted">{login.note}</div> : null}
              </td>
              <td>
                <div className="mono">{login.email}</div>
                <div className="mono">{login.password}</div>
                {login.where ? (
                  <a className="small" href={login.where} target="_blank" rel="noreferrer">
                    {login.where.replace(/^https?:\/\//, '')}
                  </a>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {made.length ? (
        <div className="gen-made">
          {made.map(([key, value]) => (
            <span className="pill gray" key={key}>{`${value} ${key}`}</span>
          ))}
        </div>
      ) : null}
      {inDrawer ? null : <h3>What happened</h3>}
      {inDrawer ? null : (
        <ul className="gen-steps">
          {response.steps.map((step) => (
            <GenRow step={step} key={step.id} />
          ))}
        </ul>
      )}
      {response.warnings?.length ? (
        <div className="notice warn" style={{ whiteSpace: 'pre-wrap' }}>
          {`Things to know:\n${response.warnings.map((warning) => `• ${warning}`).join('\n')}`}
        </div>
      ) : null}
    </div>
  );
}

// A number box that is read when the person leaves it (like the old screen's change event).
function QBox({ value, label, field, onCommit }) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText(String(value));
  }, [value]);
  return (
    <input
      type="text"
      inputMode="numeric"
      data-q={field}
      aria-label={label}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => text.trim() !== String(value) && onCommit(text.trim())}
      onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
    />
  );
}

function GenPanel({ customer, close }) {
  const [ask, setAsk] = useState({ confirm: '' });
  const askRef = useRef(ask);
  askRef.current = ask;
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [watch, setWatch] = useState(null); // {job, plan} once a run is on
  const seq = useRef(0);
  const started = useRef(false); // once a run begins, a late answer to an earlier preview must not redraw the form

  const answers = (value) => ({
    kind: value.kind,
    products: value.products,
    variantsMin: value.variantsMin,
    variantsMax: value.variantsMax,
    orders: value.orders,
    shoppers: value.shoppers,
    sales: value.sales,
  });
  const preview = async (value) => {
    seq.current += 1;
    const mine = seq.current;
    try {
      const response = await api(
        'POST',
        `/api/customers/${customer.slug}/generator`,
        answers(value),
      );
      if (mine !== seq.current || started.current) return;
      setInfo(response);
    } catch (failure) {
      setError(failure.message);
    }
  };
  const change = (patch) => {
    const next = { ...askRef.current, ...patch };
    setAsk(next);
    preview(next);
  };
  useEffect(() => {
    const running = GEN.job.get(customer.slug);
    if (running) {
      started.current = true;
      api('POST', `/api/customers/${customer.slug}/generator`, {}).then(
        (response) => setWatch({ job: running, plan: response.plan }),
        (failure) => setError(failure.message),
      );
    } else preview(askRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = async () => {
    setBusy(true);
    try {
      const { job } = await api('POST', `/api/customers/${customer.slug}/generate`, {
        ...answers(ask),
        confirm: ask.confirm,
      });
      started.current = true;
      seq.current += 1;
      GEN.job.set(customer.slug, job);
      setWatch({ job, plan: info.plan });
    } catch (failure) {
      setMsg(failure.message);
      setBusy(false);
    }
  };

  let body;
  if (error)
    body = (
      <div className="notice bad" style={{ whiteSpace: 'pre-wrap' }}>
        {error}
      </div>
    );
  else if (watch)
    body = <Watch customer={customer} job={watch.job} plan={watch.plan} close={close} />;
  else if (!info) body = <span className="skel" />;
  else {
    const { plan } = info;
    const asked = info.questions.filter((question) => question.id !== 'sales' || plan.on.pos);
    const blocked = customer.live && ask.confirm !== customer.slug;
    body = (
      <>
        <div className="muted">
          Answer these five questions. Everything else is taken from how this store is set up, and
          every kind of data it supports is made.
        </div>
        <table className="gen-table" data-testid="gen-questions">
          <thead>
            <tr>
              <th>Question</th>
              <th>Your answer</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <div>What kind of store is it?</div>
                <div className="small muted">Decides the product names, categories and sizes.</div>
              </td>
              <td>
                <Select
                  label="Kind of store"
                  block
                  value={ask.kind || info.suggested}
                  options={info.kinds.map((kind) => ({
                    value: kind.id,
                    label: kind.id === info.suggested ? `${kind.label} (this store)` : kind.label,
                  }))}
                  onChange={(kind) => change({ kind })}
                />
              </td>
            </tr>
            {asked.map((item) => {
              const capped = plan.capped.find((entry) => entry.what === item.id);
              return (
                <tr key={item.id}>
                  <td>
                    <div>{item.label}</div>
                    <div className="small muted">
                      {item.range
                        ? `${item.min} to ${item.max} each. ${item.hint}`
                        : `${item.min} to ${(plan.max[item.id] ?? item.max).toLocaleString()}${item.hint ? `. ${item.hint}` : ''}`}
                    </div>
                  </td>
                  <td>
                    {item.range ? (
                      <div className="gen-range">
                        <span>From</span>
                        <QBox
                          field="variantsMin"
                          label={item.label}
                          value={ask.variantsMin ?? plan.counts.variantsMin}
                          onCommit={(value) => change({ variantsMin: value })}
                        />
                        <span>to</span>
                        <QBox
                          field="variantsMax"
                          label={item.label}
                          value={ask.variantsMax ?? plan.counts.variantsMax}
                          onCommit={(value) => change({ variantsMax: value })}
                        />
                      </div>
                    ) : (
                      <QBox
                        field={item.id}
                        label={item.label}
                        value={ask[item.id] ?? plan.counts[item.id]}
                        onCommit={(value) => change({ [item.id]: value })}
                      />
                    )}
                    {capped ? (
                      <div className="small" style={{ color: 'var(--warn,#a15c00)' }}>
                        Will make {capped.allowed}: {capped.why}
                      </div>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <h3>Taken from the store setup</h3>
        <dl className="kv gen-derived" data-testid="gen-derived">
          {plan.derived.flatMap((item) => [
            <dt key={`t-${item.label}`}>{item.label}</dt>,
            <dd key={`d-${item.label}`}>{String(item.value)}</dd>,
          ])}
        </dl>
        {plan.steps.some((step) => !step.run) ? (
          <div className="small muted">
            {plan.steps
              .filter((step) => !step.run)
              .map((step) => (
                <div key={step.id}>{`Left out: ${step.label} (${step.why})`}</div>
              ))}
          </div>
        ) : null}
        <div className="notice warn">
          To sign in as the store admin, the generator makes a new admin password for this store
          (the old one stops working). If the store has no room for new cashiers, it signs in as
          existing ones and sets their password too. All logins are shown when it finishes.
        </div>
        {customer.live ? (
          <div>
            <div className="notice bad">
              This store is live: its real shoppers and orders are there too.
            </div>
            <Field label={`Type "${customer.slug}" to confirm`}>
              <input
                placeholder={customer.slug}
                aria-label="Type the store name to confirm"
                value={ask.confirm}
                onChange={(event) => setAsk({ ...ask, confirm: event.target.value.trim() })}
              />
            </Field>
          </div>
        ) : null}
        {msg ? (
          <div className="notice bad" style={{ whiteSpace: 'pre-wrap' }}>
            {msg}
          </div>
        ) : null}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={() => close(false)}>
            Close
          </button>
          <button
            type="button"
            className="btn p"
            data-testid="gen-go"
            disabled={blocked || busy}
            onClick={start}
          >
            Make test data
          </button>
        </div>
      </>
    );
  }
  return (
    <>
      <SideHead close={close}>
        <h2>{customer.name}: test data</h2>
      </SideHead>
      <div className="gen">{body}</div>
    </>
  );
}

// Live progress: the plan's steps tick over as the job reports them.
function Watch({ customer, job, plan, close }) {
  const [steps, setSteps] = useState(() =>
    plan.steps.map((step) => ({
      id: step.id,
      label: step.label,
      hint: step.hint,
      status: step.run ? 'pending' : 'skipped',
      note: step.run ? '' : step.why,
    })),
  );
  const [log, setLog] = useState('');
  const [end, setEnd] = useState(null); // {error} or {result}
  const logBox = useRef(null);
  useEffect(() => {
    let live = true;
    (async () => {
      let from = 0;
      let current = steps;
      let text = '';
      while (live) {
        let part;
        try {
          part = await api('GET', `/api/jobs/${job}?from=${from}`);
        } catch (failure) {
          GEN.job.delete(customer.slug);
          if (live) setEnd({ error: failure.message });
          return;
        }
        from = part.next;
        for (const line of part.lines) {
          if (line.startsWith('@@')) {
            const event = JSON.parse(line.slice(2));
            current = current.map((step) =>
              step.id === event.id
                ? { ...step, status: event.status, note: event.note || step.note }
                : step,
            );
          } else text += (text ? '\n' : '') + line;
        }
        if (!live) return;
        setSteps(current);
        setLog(text);
        if (part.status !== 'running') {
          GEN.job.delete(customer.slug);
          if (part.status === 'done') {
            GEN.last.set(customer.slug, part.result);
            forget(customer.slug);
            setEnd({ result: part.result });
          } else setEnd({ error: part.error || 'It stopped.' });
          return;
        }

        await new Promise((resolve) => {
          setTimeout(resolve, meta.polling?.jobStatus || 15000);
        });
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (logBox.current) logBox.current.scrollTop = logBox.current.scrollHeight;
  }, [log]);
  let title = <div className="muted">Making test data…</div>;
  if (end?.error)
    title = (
      <div className="notice bad" style={{ whiteSpace: 'pre-wrap' }}>
        {end.error}
      </div>
    );
  else if (end?.result)
    title = (
      <div className={`notice ${end.result.ok ? 'ok' : 'warn'}`}>
        {end.result.ok
          ? 'Done. Logins are below, and kept on the Test data tab.'
          : 'Finished, but some steps failed. They are marked below.'}
      </div>
    );
  return (
    <>
      {title}
      <ul className="gen-steps" data-testid="gen-steps">
        {steps.map((step) => (
          <GenRow step={step} key={step.id} />
        ))}
      </ul>
      <details>
        <summary className="small muted">Technical log</summary>
        <pre className="logbox" ref={logBox}>
          {log}
        </pre>
      </details>
      {end?.result ? <GenResult response={end.result} inDrawer /> : null}
      {end ? (
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            className={end.result ? 'btn p' : 'btn'}
            onClick={() => close(!!end.result)}
          >
            {end.result ? 'Done' : 'Close'}
          </button>
        </div>
      ) : null}
    </>
  );
}

export default function DataTab({ customer }) {
  const [, again] = useState(0);
  const last = GEN.last.get(customer.slug);
  const running = GEN.job.get(customer.slug);
  return (
    <>
      <div className="card">
        <h2>Test data</h2>
        <p className="muted" style={{ marginTop: -4 }}>
          Fills this store with shoppers, orders, till sales, stock and more, so you can reproduce a
          problem or try a feature. Everything it makes is marked with a short code in its name and
          email, and it never goes past the limits set for this store.
        </p>
        {customer.live ? (
          <div className="notice warn">
            This store is live. Test data would be added to real data, so you will be asked to type
            its name first.
          </div>
        ) : null}
        <div className="row">
          <button
            type="button"
            className="btn p"
            onClick={async () => {
              const done = await panel((close) => <GenPanel customer={customer} close={close} />);
              if (done) again((count) => count + 1);
            }}
          >
            {running ? 'See progress…' : 'Make test data…'}
          </button>
        </div>
      </div>
      {last ? <GenResult response={last} /> : null}
    </>
  );
}
