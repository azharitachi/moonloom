import React, { useState } from 'react';
import { api } from '../lib/api.js';
import { usePage } from '../lib/usePage.jsx';
import { Avatar } from '../ui/Listing.jsx';
import Select from '../ui/Select.jsx';
import { money } from './Billing.jsx';

const remembered = { month: '' };
const monthName = (key) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
const BROUGHT_BY = { partner: 'Sales partner', admin: 'Admin', company: 'The company' };

// The three parts of a commission, in the order of the bar.
const SPLIT_PARTS = [
  { label: 'Company cost', color: 'var(--mute)' },
  { label: 'Sales partners and admins', color: 'var(--accent, #4f46e5)' },
  { label: 'Company keeps', color: 'var(--ok, #16a34a)' },
];

// One step of "how the money moves": a label, an amount, and what it is.
function Step({ label, value, hint, tone }) {
  return (
    <div className={`cm-step${tone ? ` ${tone}` : ''}`}>
      <small>{label}</small>
      <b>{value}</b>
      {hint ? <span>{hint}</span> : null}
    </div>
  );
}

// The month's money in one picture: what stores paid, the commission on it, the company's cost, and who shares the rest.
function Flow({ sum, mny }) {
  const cost = Math.min(sum.cost, sum.commission);
  const parts = [cost, sum.paid, sum.company].map((amount, index) => ({
    ...SPLIT_PARTS[index],
    amount,
  }));
  const total = parts.reduce((all, part) => all + part.amount, 0);
  return (
    <div className="card cm-flow" data-testid="commission-flow">
      <div className="cm-steps">
        <Step label="Stores paid us" value={mny(sum.received)} hint="their paid invoices" />
        <i aria-hidden="true">→</i>
        <Step
          label="Commission"
          value={mny(sum.commission)}
          hint="the percentage in their contracts"
        />
        <i aria-hidden="true">→</i>
        <Step
          label="Left to share"
          value={mny(sum.net)}
          hint={
            sum.gap
              ? `after ${mny(cost)} cost (${mny(sum.gap)} not covered)`
              : sum.cost
                ? `after ${mny(cost)} company cost`
                : 'no company cost'
          }
          tone="strong"
        />
      </div>
      <div className="cm-bar" role="img" aria-label="How the commission is divided">
        {total
          ? parts
              .filter((part) => part.amount > 0)
              .map((part) => (
                <span
                  key={part.label}
                  title={`${part.label}: ${mny(part.amount)}`}
                  style={{ width: `${(part.amount / total) * 100}%`, background: part.color }}
                />
              ))
          : null}
      </div>
      <div className="cm-legend">
        {parts.map((part) => (
          <span key={part.label}>
            <i style={{ background: part.color }} />
            {part.label} <b>{mny(part.amount)}</b>
            {total ? <em>{` ${Math.round((part.amount / total) * 100)}%`}</em> : null}
          </span>
        ))}
      </div>
    </div>
  );
}

// Each person's share as a card with a bar; pressing one narrows the stores below to theirs.
function People({ sum, mny, who, onPick }) {
  const top = Math.max(1, ...sum.people.map((person) => person.amount), sum.company);
  return (
    <div className="cm-people">
      {sum.people.map((person) => {
        const key = person.name + person.kind;
        return (
          <button
            type="button"
            key={key}
            className={`cm-person${who === key ? ' on' : ''}`}
            aria-pressed={who === key}
            onClick={() => onPick(who === key ? '' : key)}
          >
            <Avatar name={person.name} tone="info" />
            <span className="cm-pn">
              <b>{person.name}</b>
              <small>
                {BROUGHT_BY[person.kind]} · {person.stores}{' '}
                {person.stores === 1 ? 'store' : 'stores'}
              </small>
            </span>
            <strong>{mny(person.amount)}</strong>
            <span className="cm-track">
              <span style={{ width: `${(person.amount / top) * 100}%` }} />
            </span>
          </button>
        );
      })}
      <div className="cm-person keep">
        <Avatar name="C" tone="ok" />
        <span className="cm-pn">
          <b>Company keeps</b>
          <small>After cost and shares</small>
        </span>
        <strong>{mny(sum.company)}</strong>
        <span className="cm-track">
          <span style={{ width: `${(sum.company / top) * 100}%` }} />
        </span>
      </div>
    </div>
  );
}

// One store: a line to scan, and, opened, the sum written out in words so nobody has to work it out.
function Store({ row, item, mny, open, onToggle }) {
  if (row.problem)
    return (
      <div className="cm-store">
        <div className="cm-line static">
          <Avatar name={row.store} />
          <div className="ls-main">
            <b>{row.store}</b>
            <span className="muted small">{row.problem}</span>
          </div>
        </div>
      </div>
    );
  const none = row.brought?.kind === 'company';
  return (
    <div className={`cm-store${open ? ' open' : ''}`} data-testid={`commission-${row.slug}`}>
      <button type="button" className="cm-line" aria-expanded={open} onClick={onToggle}>
        <Avatar name={row.store} />
        <div className="ls-main">
          <b>{row.store}</b>
          <span className="muted small">
            {item.partner
              ? `Paid us ${mny(row.received)}`
              : `${row.brought.name ? `${row.brought.name} · ` : ''}${BROUGHT_BY[row.brought.kind]}`}
          </span>
        </div>
        <span className="cm-cell">
          <small>{item.partner ? 'Commission' : 'Paid us'}</small>
          <b>{mny(item.partner ? row.commission : row.received)}</b>
        </span>
        <span className="cm-cell">
          <small>{item.partner ? 'You get' : none ? 'Company' : 'Their share'}</small>
          <b>{mny(item.partner || !none ? row.paid : row.company)}</b>
        </span>
        <i className="cm-chev" aria-hidden="true">
          {open ? '▾' : '▸'}
        </i>
      </button>
      {open ? (
        <ol className="cm-math">
          <li>
            <span>The store paid us</span>
            <b>{mny(row.received)}</b>
          </li>
          <li>
            <span>{`Commission at ${row.rate}%`}</span>
            <b>{mny(row.commission)}</b>
          </li>
          {item.partner ? null : (
            <li>
              <span>Company cost, taken off first</span>
              <b>{row.cost ? `− ${mny(Math.min(row.cost, row.commission))}` : 'none'}</b>
            </li>
          )}
          {item.partner ? null : (
            <li>
              <span>Left to share</span>
              <b>{mny(row.net)}</b>
            </li>
          )}
          <li className="hi">
            <span>
              {item.partner
                ? `Your share, ${row.share}% of what is left`
                : none
                  ? 'Shared with nobody'
                  : `${row.brought.name || 'Their'} share, ${row.share}% of what is left`}
            </span>
            <b>{mny(row.paid)}</b>
          </li>
          {item.partner ? null : (
            <li className="hi ok">
              <span>The company keeps</span>
              <b>{mny(row.company)}</b>
            </li>
          )}
        </ol>
      ) : null}
    </div>
  );
}

// the month's statement as a spreadsheet file
function download(item) {
  const head = item.partner
    ? ['Store', 'Paid us', 'Commission', 'Share %', 'You get']
    : [
        'Store',
        'Brought in by',
        'Paid us',
        'Rate %',
        'Commission',
        'Cost',
        'Left',
        'Share %',
        'Their share',
        'Company',
      ];
  const lines = item.rows
    .filter((row) => !row.problem)
    .map((row) =>
      (item.partner
        ? [row.store, row.received, row.commission, row.share, row.paid]
        : [
            row.store,
            `${row.brought.name || ''} (${BROUGHT_BY[row.brought.kind]})`,
            row.received,
            row.rate,
            row.commission,
            Math.min(row.cost || 0, row.commission),
            row.net,
            row.share,
            row.paid,
            row.company,
          ]
      )
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(','),
    );
  const blob = new Blob([[head.join(','), ...lines].join('\n')], { type: 'text/csv' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `commissions-${item.month}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

// for a month: what each store's commission comes to and who gets what
export default function Commissions() {
  const [month, setMonth] = useState(remembered.month);
  const [who, setWho] = useState('');
  const [open, setOpen] = useState('');
  const [find, setFind] = useState('');
  const state = usePage(
    () => api('GET', `/api/billing/commissions${month ? `?month=${month}` : ''}`),
    [month],
  );
  const item = state.data;
  if (item) remembered.month = item.month;
  let heading = (
    <div>
      <h1>Commissions</h1>
    </div>
  );
  let body = (
    <div className="muted">
      <span className="spin" style={{ verticalAlign: 'middle', marginRight: 8 }} />
      Adding up the payments…
    </div>
  );
  if (state.error && !item) body = <div className="notice warn">{state.error.message}</div>;
  if (item) {
    const mny = (amount) => money(amount, item.currency);
    const sum = item.summary;
    const at = item.months.indexOf(item.month);
    // months are listed newest first: "earlier" is further along the list
    const step = (move) => {
      const next = item.months[at + move];
      if (next) {
        setMonth(next);
        setWho('');
        setOpen('');
      }
    };
    heading = (
      <>
        <div>
          <h1>{item.partner ? 'Your commission' : 'Commissions'}</h1>
          <p className="lead">
            {item.partner
              ? 'Your share of the commission on what the stores you brought in paid this month.'
              : "The commission is a percentage of what each store paid us this month. The company's cost comes off first, then what is left is shared."}
          </p>
        </div>
        <span className="sp" />
        <div className="cm-month">
          <button
            type="button"
            className="btn s"
            aria-label="Earlier month"
            disabled={at >= item.months.length - 1}
            onClick={() => step(1)}
          >
            ‹
          </button>
          <Select
            value={item.month}
            label="Month"
            options={item.months.map((key) => ({ value: key, label: monthName(key) }))}
            onChange={(value) => {
              setMonth(value);
              setWho('');
              setOpen('');
            }}
          />
          <button
            type="button"
            className="btn s"
            aria-label="Later month"
            disabled={at <= 0}
            onClick={() => step(-1)}
          >
            ›
          </button>
          {item.rows.length ? (
            <button
              type="button"
              className="btn"
              style={{ marginLeft: 8 }}
              onClick={() => download(item)}
            >
              Download CSV
            </button>
          ) : null}
        </div>
      </>
    );
    if (!item.rows.length)
      body = (
        <div className="card cm-empty">
          <h2>{`No commission in ${monthName(item.month)}`}</h2>
          <p className="muted">
            A store has one when it paid an invoice that month and its contract (Contracts) sets a
            commission or a cost.
          </p>
        </div>
      );
    else {
      const word = find.trim().toLowerCase();
      const rows = item.rows
        .filter((row) => !who || `${row.brought?.name || ''}${row.brought?.kind || ''}` === who)
        .filter((row) => !word || row.store.toLowerCase().includes(word))
        .sort((one, two) => (two.commission || 0) - (one.commission || 0));
      body = (
        <>
          {item.partner ? (
            <div className="card cm-mine">
              <small>You get</small>
              <b>{mny(sum.paid)}</b>
              <span className="muted">
                {`this month, from ${item.rows.filter((row) => !row.problem).length} ${item.rows.filter((row) => !row.problem).length === 1 ? 'store' : 'stores'} that paid ${mny(sum.received)}`}
              </span>
            </div>
          ) : (
            <>
              <Flow sum={sum} mny={mny} />
              <h2 className="cm-h">Who gets what</h2>
              <People sum={sum} mny={mny} who={who} onPick={setWho} />
            </>
          )}
          <div className="cm-head">
            <h2 className="cm-h">Store by store</h2>
            {who ? (
              <button type="button" className="chip on" onClick={() => setWho('')}>
                Only{' '}
                {sum.people.find((person) => person.name + person.kind === who)?.name ||
                  'one person'}{' '}
                ✕
              </button>
            ) : null}
            <span className="sp" />
            {item.rows.length > 6 ? (
              <input
                type="search"
                className="bl-find"
                placeholder="Find a store"
                aria-label="Find a store"
                value={find}
                onChange={(event) => setFind(event.target.value)}
              />
            ) : null}
          </div>
          <div className="card bl-card" data-testid="commissions-stores">
            {rows.length ? (
              rows.map((row) => (
                <Store
                  key={row.slug || row.store}
                  row={row}
                  item={item}
                  mny={mny}
                  open={open === (row.slug || row.store)}
                  onToggle={() =>
                    setOpen(open === (row.slug || row.store) ? '' : row.slug || row.store)
                  }
                />
              ))
            ) : (
              <p className="muted" style={{ margin: 16 }}>
                No store matches.
              </p>
            )}
          </div>
          <p className="small muted" style={{ margin: '4px 2px 0' }}>
            &quot;Paid us&quot; is what the store paid in the month: its invoices marked as paid, by
            the day the payment was received. An invoice that is not paid yet is not counted.
          </p>
        </>
      );
    }
  }
  return (
    <>
      <div className="head">{heading}</div>
      <div className="cm-wrap" data-testid="commissions">
        {body}
      </div>
    </>
  );
}
