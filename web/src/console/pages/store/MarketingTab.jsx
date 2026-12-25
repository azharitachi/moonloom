import React, { useState } from 'react';
import { api } from '../../lib/api.js';
import { pending, usePage } from '../../lib/usePage.jsx';
import { forget, refresh } from '../../state/store.js';
import Field from '../../ui/Field.jsx';
import { confirmBox, failBox, SideHead } from '../../ui/dialogs.jsx';
import { panel, toast } from '../../ui/ui.js';

// A store's marketing requests: invoice, payment, start, results.
const STEPS = [
  ['requested', 'Requested'],
  ['invoiced', 'Invoiced'],
  ['paid', 'Paid'],
  ['running', 'Running'],
  ['finished', 'Finished'],
];
const TODAY = {
  requested: [
    'The owner is waiting for an invoice.',
    'Check the campaign below, then send the invoice.',
  ],
  invoiced: [
    'Invoice sent. Waiting for the money.',
    'Press the button when it arrives. Marking the invoice paid in Billing does the same.',
  ],
  paid: [
    'Paid. The ads are ready to be set up.',
    'Create the ads from the campaign below, then press Ads started.',
  ],
  running: [
    'The ads are running.',
    'When they end, copy the numbers from the ad tools and finish with results.',
  ],
};
const PILL = {
  requested: 'soon',
  invoiced: 'info',
  paid: 'soon',
  running: 'ok',
  finished: 'gray',
  cancelled: 'gray',
};
const WORD = { ...Object.fromEntries(STEPS), cancelled: 'Cancelled' };
const money = (value) => Number(value).toLocaleString('en-PK');

// The whole campaign as plain text, to paste or keep.
function marketingText(request) {
  const lines = [];
  for (const item of request.pack.campaigns) {
    lines.push(
      `${item.tool}`,
      `Objective: ${item.objective}`,
      `Where: ${item.placements}`,
      `Daily budget: ${money(item.dailyBudget)} for ${request.days} days`,
      `Audience: ${item.audience}`,
      `Link: ${item.link}`,
      `Button: ${item.cta}`,
    );
    item.ads.forEach((ad, index) =>
      lines.push(`Ad ${index + 1} headline: ${ad.headline}`, `Ad ${index + 1} text: ${ad.text}`),
    );
    lines.push('');
  }
  lines.push('Rules while it runs:', ...request.pack.rules.map((rule) => `- ${rule}`));
  return lines.join('\n');
}

function PackView({ request }) {
  const [open, setOpen] = useState(request.status === 'requested' || request.status === 'paid');
  return (
    <div className="mk-pack" data-testid="mk-pack">
      <button
        type="button"
        className="mk-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span>Campaign to set up</span>
        <small>
          {request.pack.campaigns.length} {request.pack.campaigns.length === 1 ? 'tool' : 'tools'}
        </small>
        <i aria-hidden="true">{open ? '▾' : '▸'}</i>
      </button>
      {open ? (
        <div className="mk-pack-body">
          <p className="muted">{request.pack.summary}</p>
          {request.pack.campaigns.map((item) => (
            <div className="mk-camp" key={item.tool + item.link}>
              <div className="mk-camp-head">
                <b>{item.tool}</b>
                <span className="pill gray">{money(item.dailyBudget)} a day</span>
              </div>
              <dl className="mk-facts">
                <dt>Goal</dt>
                <dd>{item.objective}</dd>
                <dt>Where</dt>
                <dd>{item.placements}</dd>
                <dt>Audience</dt>
                <dd>{item.audience}</dd>
                <dt>Link</dt>
                <dd style={{ wordBreak: 'break-all' }}>{item.link}</dd>
                <dt>Button</dt>
                <dd>{item.cta}</dd>
              </dl>
              {item.ads.map((ad, index) => (
                <div className="mk-ad" key={ad.headline}>
                  <small>Ad {index + 1}</small>
                  <b>{ad.headline}</b>
                  <div>{ad.text}</div>
                </div>
              ))}
            </div>
          ))}
          <b>While it runs</b>
          <ul className="small">
            {request.pack.rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
          <button
            type="button"
            className="btn"
            onClick={async () => {
              await navigator.clipboard.writeText(marketingText(request));
              toast('Campaign copied');
            }}
          >
            Copy the whole campaign
          </button>
        </div>
      ) : null}
    </div>
  );
}

function FinishPanel({ customer, request, close }) {
  const sold = request.sales;
  const [value, setValue] = useState({
    spent: String(request.budget),
    reach: '',
    clicks: '',
    orders: sold ? String(sold.orders) : '',
    revenue: sold ? String(sold.revenue) : '',
    note: '',
  });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const put = (key) => (event) => setValue({ ...value, [key]: event.target.value.trim() });
  const field = (key, text, hint) => (
    <>
      <Field label={text}>
        <input type="text" inputMode="numeric" value={value[key]} onChange={put(key)} />
      </Field>
      {hint ? <div className="small muted">{hint}</div> : null}
    </>
  );
  const save = async () => {
    setBusy(true);
    try {
      await api('POST', `/api/customers/${customer.slug}/marketing-finished`, {
        id: request.id,
        ...value,
      });
      toast('Finished. The owner was emailed.');
      close(true);
    } catch (error) {
      setMsg(error.message);
      setBusy(false);
    }
  };
  return (
    <>
      <SideHead close={close}>
        <h2>Results: {request.target_name}</h2>
      </SideHead>
      <div className="muted small">
        Copy these from the ad tools. The owner sees them in Admin → Marketing.
      </div>
      {field('spent', 'Spent on ads', `The ad budget was ${money(request.budget)}.`)}
      {field('reach', 'People reached')}
      {field('clicks', 'Visits to the store (link clicks)')}
      {field(
        'orders',
        'Orders',
        sold
          ? 'Filled in with all the store’s orders since the ads started; the ad tools cannot tell the store which came from ads. Change it if you know better.'
          : '',
      )}
      {field('revenue', 'Sales')}
      <Field label="A short note for the owner (optional)">
        <input
          type="text"
          maxLength={300}
          value={value.note}
          onChange={(event) => setValue({ ...value, note: event.target.value })}
        />
      </Field>
      {msg ? <div className="notice bad">{msg}</div> : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close(false)}>
          Cancel
        </button>
        <button type="button" className="btn p" disabled={busy} onClick={save}>
          Finish and tell the owner
        </button>
      </div>
    </>
  );
}

function Detail({ request, next, close }) {
  const at = STEPS.findIndex(([key]) => key === request.status);
  const guide = TODAY[request.status];
  return (
    <div className="mk-detail" data-testid="mk-detail">
      <SideHead close={close}>
        <h2>{request.target_name}</h2>
      </SideHead>
      <div className="mk-meta">
        <span className={`pill ${PILL[request.status] || 'gray'}`}>{WORD[request.status]}</span>
        {request.platforms.map((name) => (
          <span className="chip" key={name}>
            {name}
          </span>
        ))}
        <span className="muted small">{request.days} days</span>
      </div>
      {at >= 0 ? (
        <ol className="mk-steps" aria-label="Progress">
          {STEPS.map(([key, label], index) => (
            <li key={key} className={index < at ? 'done' : index === at ? 'now' : ''}>
              <i aria-hidden="true">{index < at || at === 4 ? '✓' : index + 1}</i>
              <span>{label}</span>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="mk-money">
        <div>
          <small>Ad budget</small>
          <b>{money(request.budget)}</b>
        </div>
        <div>
          <small>Our fee</small>
          <b>{money(request.fee)}</b>
        </div>
        <div>
          <small>Store pays</small>
          <b>{money(request.total)}</b>
          {request.invoice_no ? <em>invoice {request.invoice_no}</em> : null}
        </div>
      </div>
      {request.note ? <div className="mk-note">Owner’s note: {request.note}</div> : null}
      {next && guide ? (
        <div className="mk-next">
          <div>
            <b>{guide[0]}</b>
            <div className="small muted">{guide[1]}</div>
          </div>
          <button
            type="button"
            className="btn p"
            onClick={async () => {
              close(false);
              await next[1]();
            }}
          >
            {next[0]}
          </button>
        </div>
      ) : null}
      {request.results ? (
        <div className="mk-results">
          {[
            ['Spent', request.results.spent],
            ['Reached', request.results.reach],
            ['Visits', request.results.clicks],
            ['Orders', request.results.orders],
            ['Sales', request.results.revenue],
          ].map(([label, value]) => (
            <div key={label}>
              <small>{label}</small>
              <b>{money(value)}</b>
            </div>
          ))}
        </div>
      ) : null}
      {request.pack ? <PackView request={request} /> : null}
    </div>
  );
}

export default function MarketingTab({ customer }) {
  const state = usePage(
    () => api('GET', `/api/customers/${customer.slug}/marketing`),
    [customer.slug],
  );
  const wait = pending(state);
  if (wait) return <span className="skel" />;
  const { data } = state;
  const reload = () => {
    forget(customer.slug);
    refresh();
  };
  const post = async (action, extra, done) => {
    try {
      await api('POST', `/api/customers/${customer.slug}/${action}`, extra);
      toast(done);
    } catch (error) {
      await failBox(error);
    }
    reload();
  };
  if (data.needsUpdate)
    return (
      <div className="notice">
        This store runs an older version without Marketing. Update it (Updates tab), then update its
        database.
      </div>
    );
  if (!data.requests.length)
    return (
      <div className="card mk-empty">
        <h2>No marketing requests yet</h2>
        <p className="muted">
          When the owner asks for ads in Admin → Marketing, the request shows up here with a ready
          campaign, and you take it from invoice to results.
        </p>
      </div>
    );
  return <Requests customer={customer} requests={data.requests} post={post} reload={reload} />;
}

const SHOW = 10;
const GROUPS = [
  ['todo', 'Needs you', (item) => item.status === 'requested' || item.status === 'paid'],
  ['wait', 'Waiting for payment', (item) => item.status === 'invoiced'],
  ['running', 'Running', (item) => item.status === 'running'],
  ['done', 'Finished', (item) => item.status === 'finished' || item.status === 'cancelled'],
  ['all', 'All', () => true],
];

function Requests({ customer, requests, post, reload }) {
  const counts = Object.fromEntries(
    GROUPS.map(([key, , test]) => [key, requests.filter(test).length]),
  );
  const [group, setGroup] = useState(counts.todo ? 'todo' : 'all');
  const [shown, setShown] = useState(SHOW);
  const [find, setFind] = useState('');
  const test = GROUPS.find(([key]) => key === group)[2];
  const word = find.trim().toLowerCase();
  const list = requests.filter(
    (item) => test(item) && (!word || item.target_name.toLowerCase().includes(word)),
  );
  const nextOf = (request) =>
    ({
      requested: [
        'Send invoice',
        () => post('marketing-invoice', { id: request.id }, 'Invoice sent to the owner'),
      ],
      invoiced: [
        'Payment received',
        async () => {
          if (
            await confirmBox(
              'Payment received?',
              'Only press this when the money has arrived. (Marking the invoice paid in Billing does the same.)',
              'Yes, paid',
            )
          )
            await post('marketing-paid', { id: request.id }, 'Payment noted');
        },
      ],
      paid: [
        'Ads started',
        () => post('marketing-started', { id: request.id }, 'The owner was told the ads started'),
      ],
      running: [
        'Finish with results',
        async () => {
          if (
            await panel((close) => (
              <FinishPanel customer={customer} request={request} close={close} />
            ))
          )
            reload();
        },
      ],
    })[request.status];
  const open = (request) =>
    panel((close) => <Detail request={request} next={nextOf(request)} close={close} />);
  const todo = counts.todo;
  return (
    <div className="mk-wrap">
      <div className="mk-head">
        <h2>Marketing</h2>
        <span className={`pill ${todo ? 'soon' : 'gray'}`}>
          {todo ? `${todo} ${todo === 1 ? 'needs' : 'need'} you now` : 'Nothing waiting on you'}
        </span>
      </div>
      <div className="mk-tools">
        <div className="chips" role="tablist" aria-label="Show">
          {GROUPS.filter(([key]) => key === 'all' || counts[key] > 0 || key === group).map(
            ([key, label]) => (
              <button
                type="button"
                role="tab"
                aria-selected={group === key}
                className={`chip${group === key ? ' on' : ''}`}
                key={key}
                data-testid={`mk-tab-${key}`}
                onClick={() => {
                  setGroup(key);
                  setShown(SHOW);
                }}
              >
                {label} <b>{counts[key]}</b>
              </button>
            ),
          )}
        </div>
        {requests.length > SHOW ? (
          <input
            type="search"
            className="mk-find"
            placeholder="Find a product or campaign"
            aria-label="Find a request"
            value={find}
            onChange={(event) => {
              setFind(event.target.value);
              setShown(SHOW);
            }}
          />
        ) : null}
      </div>
      {list.length ? (
        <div className="card mk-list">
          {list.slice(0, shown).map((request) => {
            const next = nextOf(request);
            return (
              <div className="mk-row" data-testid="mk-request" key={request.id}>
                <button type="button" className="mk-open" onClick={() => open(request)}>
                  <b>{request.target_name}</b>
                  <span className="muted small">
                    {request.platforms.join(', ')} · {request.days} days · {money(request.total)}
                    {request.invoice_no ? ` · ${request.invoice_no}` : ''}
                  </span>
                </button>
                <span className={`pill ${PILL[request.status] || 'gray'}`}>
                  {WORD[request.status]}
                </span>
                {next ? (
                  <button type="button" className="btn p" data-testid="mk-next" onClick={next[1]}>
                    {next[0]}
                  </button>
                ) : (
                  <button type="button" className="btn" onClick={() => open(request)}>
                    {request.results ? 'Results' : 'Details'}
                  </button>
                )}
              </div>
            );
          })}
          {list.length > shown ? (
            <button type="button" className="btn mk-more" onClick={() => setShown(shown + SHOW)}>
              Show {Math.min(SHOW, list.length - shown)} more ({list.length - shown} left)
            </button>
          ) : null}
        </div>
      ) : (
        <div className="card muted">Nothing matches.</div>
      )}
    </div>
  );
}
