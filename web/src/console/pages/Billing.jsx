import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { fmt, fmtDay, plural } from '../lib/format.js';
import { doJob } from '../lib/jobs.js';
import { pending, usePage } from '../lib/usePage.jsx';
import { appState, fetchStatus, isApprover, loadCustomers, refresh } from '../state/store.js';
import Field from '../ui/Field.jsx';
import Icon from '../ui/Icon.jsx';
import MobileTabs from '../ui/MobileTabs.jsx';
import Select from '../ui/Select.jsx';
import { SideHead, confirmBox, failBox } from '../ui/dialogs.jsx';
import { panel, toast } from '../ui/ui.js';

export const money = (number, cur) =>
  `${cur || 'Rs.'} ${Number(number || 0).toLocaleString('en-US')}`;
const INV = {
  draft: ['Not sent yet', 'gray'],
  sent: ['Waiting for payment', 'soon'],
  paid: ['Paid', 'ok'],
  void: ['Cancelled', 'gray'],
};
const todayStr = () => new Date().toISOString().slice(0, 10);
const remember = { filter: 'open', tab: 'invoices' }; // kept while moving between screens

const describe = (store, months) =>
  months
    ? `eStore Operations subscription for ${store.name}: ${plural(months, 'month')}`
    : `eStore Operations service for ${store.name}`;

// Create an invoice for a store; afterwards the invoice opens so it can be sent.
function InvoicePanel({ data, slug, close, after }) {
  const first = data.stores.find((store) => store.slug === slug) || data.stores[0];
  const [store, setStore] = useState(first);
  const [months, setMonths] = useState(12);
  const make = (shop, monthCount) => {
    const value = shop.billing || {};
    return {
      name: value.name || shop.name,
      email: value.email || shop.adminEmail || '',
      amount: value.monthly ? String(value.monthly * (monthCount || 1)) : '',
      desc: describe(shop, monthCount),
      due: '7',
      note: '',
    };
  };
  const [form, setForm] = useState(() => make(first, 12));
  const touched = useRef(false);
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const pick = (slugValue) => {
    const next = data.stores.find((entry) => entry.slug === slugValue);
    setStore(next);
    touched.current = false;
    setForm(make(next, months));
  };
  const period = (value) => {
    setMonths(value);
    const { monthly } = store.billing || {};
    setForm({
      ...form,
      amount: monthly && value ? String(monthly * value) : form.amount,
      desc: touched.current ? form.desc : describe(store, value),
    });
  };
  const create = async () => {
    setBusy(true);
    try {
      const response = await api('POST', '/api/billing/invoices', {
        slug: store.slug,
        billToName: form.name,
        billToEmail: form.email,
        amount: form.amount,
        months,
        description: form.desc,
        dueDays: form.due,
        note: form.note,
      });
      close(response.invoice.id);
    } catch (error) {
      setBusy(false);
      await failBox(error);
    }
  };
  return (
    <>
      <SideHead close={close}>
        <h2>New invoice</h2>
      </SideHead>
      <div className="form">
        <Field label="Store">
          <Select
            value={store.slug}
            label="Store"
            block
            options={data.stores.map((entry) => ({ value: entry.slug, label: entry.name }))}
            onChange={pick}
          />
        </Field>
        <div className="two">
          <Field label="Bill to">
            <input value={form.name} onChange={set('name')} />
          </Field>
          <Field label="Send to (email)">
            <input type="email" value={form.email} onChange={set('email')} />
          </Field>
        </div>
        <div className="two">
          <Field label="Renewal covered">
            <Select
              value={months}
              label="Period"
              block
              options={[
                [1, '1 month'],
                [3, '3 months'],
                [6, '6 months'],
                [12, '12 months'],
                [0, 'Not a renewal'],
              ].map(([value, label]) => ({ value, label }))}
              onChange={period}
            />
          </Field>
          <Field label={`Amount (${data.currency})`}>
            <input
              type="number"
              min="1"
              inputMode="numeric"
              value={form.amount}
              onChange={set('amount')}
            />
          </Field>
        </div>
        <Field label="Description">
          <input
            value={form.desc}
            onChange={(event) => {
              touched.current = true;
              set('desc')(event);
            }}
          />
        </Field>
        <div className="two">
          <Field label="Pay within (days)">
            <input type="number" min="0" max="90" value={form.due} onChange={set('due')} />
          </Field>
          <span />
        </div>
        <Field label="Note on the invoice (optional)">
          <textarea
            rows={2}
            style={{ minHeight: 84, padding: '10px 14px', lineHeight: 1.5 }}
            value={form.note}
            onChange={set('note')}
          />
        </Field>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
        <button type="button" className="btn" onClick={() => close()}>
          Cancel
        </button>
        <button type="button" className="btn p" disabled={busy} onClick={create}>
          Create invoice
        </button>
      </div>
    </>
  );
}

// create an invoice for a store; afterwards the invoice opens so it can be sent
export async function invoiceForm(slug, after) {
  const data = await api('GET', '/api/billing');
  if (!data.stores.length) {
    toast('Add a store first', 'bad');
    return;
  }
  const id = await panel((close) => <InvoicePanel data={data} slug={slug} close={close} />);
  if (id) await invoiceView(id, after);
  else if (after) after();
}

const esc = (text) =>
  String(text).replace(/[&<>]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]);

// one invoice: preview, history and what can be done next
function InvoicePanelView({ inv, close }) {
  const [kind, setKind] = useState(inv.status === 'paid' ? 'receipt' : 'invoice');
  const [tab, setTab] = useState('invoice');
  const [html, setHtml] = useState('');
  const frame = useRef(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    api('GET', `/api/billing/invoices/${inv.id}/doc?kind=${kind}`).then(
      (data) => live && setHtml(data.html),
      (error) =>
        live && setHtml(`<p style="font:14px sans-serif;padding:16px">${esc(error.message)}</p>`),
    );
    return () => {
      live = false;
    };
  }, [inv.id, kind]);
  const { id } = inv;
  // an action changes the invoice, so the panel is closed and opened again with what is now true
  const run = (work, ok) => async () => {
    setBusy(true);
    try {
      await work();
      toast(ok);
      close('again');
    } catch (error) {
      setBusy(false);
      await failBox(error);
    }
  };
  const open = ['draft', 'sent'].includes(inv.status);
  return (
    <div className="inv-show">
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>{inv.no}</h2>
        <span className={`pill ${INV[inv.status][1]}`}>{INV[inv.status][0]}</span>
      </SideHead>
      <div className="small muted" style={{ margin: '6px 0 10px' }}>
        {`${inv.customer} · ${money(inv.total, inv.currency)} · to ${inv.billTo.email}`}
      </div>
      <div className="bl-tabs" role="tablist" aria-label="Invoice sections">
        {[
          ['invoice', inv.status === 'paid' ? 'Receipt and invoice' : 'Invoice'],
          ['history', `History (${inv.history.length})`],
        ].map(([key, text]) => (
          <button
            type="button"
            role="tab"
            aria-selected={tab === key}
            key={key}
            className={`bl-tab${tab === key ? ' on' : ''}`}
            onClick={() => setTab(key)}
          >
            {text}
          </button>
        ))}
      </div>
      {tab === 'history' ? (
        <ol className="bl-history" data-testid="invoice-history">
          {inv.history
            .slice()
            .reverse()
            .map((item) => (
              <li key={`${item.at}-${item.text}`}>
                <b>{item.text}</b>
                <span className="small muted">{fmt(item.at)}</span>
              </li>
            ))}
        </ol>
      ) : (
        <div className="inv-body">
          {inv.status === 'paid' ? (
            <div className="chips">
              {[
                ['receipt', 'Receipt'],
                ['invoice', 'Invoice'],
              ].map(([key, text]) => (
                <button
                  type="button"
                  key={key}
                  className={`chip${kind === key ? ' on' : ''}`}
                  onClick={() => setKind(key)}
                >
                  {text}
                </button>
              ))}
            </div>
          ) : null}
          <iframe
            ref={frame}
            title="Preview"
            srcDoc={html}
            style={{
              width: '100%',
              flex: 1,
              minHeight: 240,
              border: '1px solid var(--line)',
              borderRadius: 10,
              background: '#fff',
            }}
          />
          <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
            {open ? (
              <button
                type="button"
                className="btn p"
                disabled={busy}
                onClick={run(
                  () => api('POST', `/api/billing/invoices/${id}/send`, {}),
                  `Invoice emailed to ${inv.billTo.email}`,
                )}
              >
                {inv.status === 'draft' ? `Email invoice to ${inv.billTo.email}` : 'Email it again'}
              </button>
            ) : null}
            {inv.status === 'draft' ? (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={run(
                  () => api('POST', `/api/billing/invoices/${id}/send`, { manual: true }),
                  'Marked as sent',
                )}
              >
                I sent it myself
              </button>
            ) : null}
            {open ? (
              <button type="button" className="btn" onClick={() => close('pay')}>
                Payment received…
              </button>
            ) : null}
            {open ? (
              <button
                type="button"
                className="btn d g"
                disabled={busy}
                onClick={async () => {
                  if (
                    await confirmBox(
                      `Cancel ${inv.no}?`,
                      'It stays in the list as cancelled. Nothing is sent to the customer.',
                      'Cancel invoice',
                      true,
                    )
                  )
                    run(
                      () => api('POST', `/api/billing/invoices/${id}/void`, {}),
                      'Invoice cancelled',
                    )();
                }}
              >
                Cancel invoice
              </button>
            ) : null}
            {inv.status === 'paid' ? (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={run(
                  () => api('POST', `/api/billing/invoices/${id}/receipt`, {}),
                  'Receipt emailed',
                )}
              >
                {inv.paid.receiptSentAt ? 'Email receipt again' : 'Email receipt'}
              </button>
            ) : null}
            <span className="sp" />
            <button
              type="button"
              className="btn g"
              onClick={() => {
                frame.current.contentWindow.focus();
                frame.current.contentWindow.print();
              }}
            >
              Print / save as PDF
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export async function invoiceView(id, after) {
  const data = await api('GET', '/api/billing');
  const inv = data.invoices.find((invoice) => invoice.id === id);
  if (!inv) return;
  const result = await panel((close) => <InvoicePanelView inv={inv} close={close} />);
  if (result === 'again') {
    await invoiceView(id, after);
    return;
  }
  if (result === 'pay') {
    await payForm(inv, after);
    return;
  }
  if (after) after();
}

// the customer has paid: record it once the money is really in
function PayPanel({ inv, methods, close }) {
  const [form, setForm] = useState({
    when: todayStr(),
    method: 'Bank transfer',
    ref: '',
    note: '',
  });
  const [extend, setExtend] = useState(inv.months > 0);
  const [receipt, setReceipt] = useState(true);
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  return (
    <>
      <SideHead close={close}>
        <h2>{`Payment received for ${inv.no}?`}</h2>
      </SideHead>
      <div className="notice warn">
        {`Record this only after you have checked that ${money(inv.total, inv.currency)} is in your account.`}
      </div>
      <div className="form" style={{ marginTop: 10 }}>
        <div className="two">
          <Field label="Date received">
            <input type="date" value={form.when} max={todayStr()} onChange={set('when')} />
          </Field>
          <Field label="How they paid">
            <Select
              value={form.method}
              label="How they paid"
              block
              options={methods.map((method) => ({ value: method, label: method }))}
              onChange={(method) => setForm({ ...form, method })}
            />
          </Field>
        </div>
        <Field label="Reference">
          <input
            placeholder="Transaction number"
            autoComplete="off"
            value={form.ref}
            onChange={set('ref')}
          />
        </Field>
        <Field label="Your note (not sent)">
          <input placeholder="Optional" value={form.note} onChange={set('note')} />
        </Field>
        {inv.months > 0 ? (
          <label className="row" style={{ gap: 8, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={extend}
              onChange={(event) => setExtend(event.target.checked)}
            />
            {`Renew ${inv.customer} by ${plural(inv.months, 'month')} now`}
          </label>
        ) : null}
        <label className="row" style={{ gap: 8, alignItems: 'center' }}>
          <input
            type="checkbox"
            checked={receipt}
            onChange={(event) => setReceipt(event.target.checked)}
          />
          {`Email the receipt to ${inv.billTo.email}`}
        </label>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
        <button type="button" className="btn" onClick={() => close()}>
          Cancel
        </button>
        <button
          type="button"
          className="btn p"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            close({
              paidOn: form.when,
              method: form.method,
              reference: form.ref,
              note: form.note,
              extend,
              sendReceipt: receipt,
            });
          }}
        >
          Record payment
        </button>
      </div>
    </>
  );
}

export async function payForm(inv, after) {
  const data = await api('GET', '/api/billing');
  const body = await panel((close) => <PayPanel inv={inv} methods={data.methods} close={close} />);
  if (!body) {
    if (after) after();
    return;
  }
  try {
    const job = await doJob('POST', `/api/billing/invoices/${inv.id}/paid`, body);
    toast(job.emailError ? 'Payment recorded. The receipt email failed.' : 'Payment recorded');
    appState.st.clear();
    await loadCustomers();
    if (job.emailError)
      await failBox(
        new Error(`The payment is saved, but the receipt was not emailed: ${job.emailError}`),
      );
  } catch (error) {
    await failBox(error);
  }
  await invoiceView(inv.id, after);
}

// What Cloudflare has charged since the Console was set up (owners and admins only)
function CloudCostCard() {
  const state = usePage(() => api('GET', '/api/billing/cloudflare'));
  let body = <div className="muted">Asking Cloudflare…</div>;
  if (state.error && !state.data) body = <div className="notice warn">{state.error.message}</div>;
  else if (state.data) {
    const item = state.data;
    const mny = (cost) =>
      `${item.currency} ${cost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (!item.available)
      body = (
        <>
          <div className="notice warn">{item.reason}</div>
          <p className="small muted" style={{ margin: '10px 0 0' }}>
            The exact amount is always on Cloudflare: Manage account → Billing.
          </p>
        </>
      );
    else
      body = (
        <>
          <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div>
              <div className="small muted">{`Since ${fmtDay(item.since)}`}</div>
              <div className="stat" style={{ fontSize: '1.7rem' }}>
                {mny(item.total)}
              </div>
            </div>
            <div className="small" style={{ lineHeight: 1.7 }}>
              {item.months.map((month) => (
                <div key={month.month}>
                  <b>{month.month}</b>
                  {`  ${mny(month.cost)}`}
                </div>
              ))}
            </div>
          </div>
          {item.services.length ? (
            <table style={{ marginTop: 12 }}>
              <tbody>
                <tr>
                  <th>Service</th>
                  <th>Cost</th>
                </tr>
                {item.services.map((service) => (
                  <tr key={service.name}>
                    <td>{service.name}</td>
                    <td>{mny(service.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted" style={{ margin: '10px 0 0' }}>
              Nothing charged yet.
            </p>
          )}
        </>
      );
  }
  return (
    <div className="card">
      <h2>Cloudflare costs so far</h2>
      {body}
    </div>
  );
}

// the stores whose subscription ends soon (or has ended) and that have no open invoice yet, most urgent first
const URGENCY = (need) => {
  if (!need.active)
    return { tone: 'bad', label: 'Ended', note: `Ended on ${fmtDay(need.expiresAt)}` };
  if (need.daysLeft <= 0)
    return { tone: 'bad', label: 'Ends today', note: `Ends on ${fmtDay(need.expiresAt)}` };
  let tone = 'soon';
  if (need.daysLeft > 14) tone = 'ok';
  return {
    tone: need.daysLeft <= 7 ? 'bad' : tone,
    label: `${plural(need.daysLeft, 'day')} left`,
    note: `Ends on ${fmtDay(need.expiresAt)}`,
  };
};

function NeedsInvoice({ needs, cur }) {
  const ended = needs.filter((need) => !need.active).length;
  return (
    <div className="card ni" data-testid="needs-invoice">
      <div className="row">
        <div>
          <h2 style={{ margin: 0 }}>
            Needs an invoice <span className="pill gray">{needs.length}</span>
          </h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            {`These subscriptions end within 30 days and have no open invoice.${ended ? ` ${ended} already ${ended === 1 ? 'has' : 'have'} ended.` : ''}`}
          </p>
        </div>
      </div>
      <div className="ni-list">
        {needs.map((need) => {
          const urgent = URGENCY(need);
          const share = need.active ? Math.max(0, Math.min(1, need.daysLeft / 30)) : 0;
          return (
            <div
              className={`ni-row ${urgent.tone}`}
              key={need.slug}
              data-testid={`needs-${need.slug}`}
            >
              <span className="ni-av" aria-hidden="true">
                {(need.name || '?').trim().charAt(0).toUpperCase()}
              </span>
              <div className="ni-who">
                <Link className="ni-name" to={`/store/${need.slug}/subscription`}>
                  {need.name}
                </Link>
                <div className="small muted">{urgent.note}</div>
              </div>
              <div className="ni-left">
                <span className={`pill ${urgent.tone}`}>{urgent.label}</span>
                <div className={`thread ${urgent.tone === 'ok' ? '' : urgent.tone}`}>
                  <i style={{ width: `${Math.round(share * 100)}%` }} />
                </div>
              </div>
              <div className="ni-amt small muted">
                {need.billing?.monthly ? (
                  <>
                    <b>{money(need.billing.monthly, cur)}</b>
                    <br />
                    last billed per month
                  </>
                ) : (
                  'No price saved yet'
                )}
              </div>
              <button
                type="button"
                className="btn s p"
                onClick={() => invoiceForm(need.slug, refresh)}
              >
                Create invoice
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const DAYMS = 86400000;
const isOpen = (item) => ['draft', 'sent'].includes(item.status);
const lateBy = (item) =>
  isOpen(item) ? Math.floor((Date.now() - Date.parse(item.due)) / DAYMS) : 0;
// "Due in 3 days" / "Overdue by 5 days" / "Paid 3 Dec"
function dueText(item) {
  if (item.status === 'paid') return { text: `Paid ${fmtDay(item.paid?.at)}`, tone: '' };
  if (item.status === 'void') return { text: 'Cancelled', tone: '' };
  const late = lateBy(item);
  if (Date.parse(item.due) < Date.now() && late >= 1)
    return { text: `Overdue by ${plural(late, 'day')}`, tone: 'late' };
  const left = Math.ceil((Date.parse(item.due) - Date.now()) / DAYMS);
  if (left <= 0) return { text: 'Due today', tone: 'soon' };
  return { text: `Due in ${plural(left, 'day')}`, tone: left <= 3 ? 'soon' : '' };
}

const SHOW = 12;
const FILTERS = [
  ['open', 'Waiting for payment', (item) => isOpen(item)],
  ['late', 'Overdue', (item) => lateBy(item) >= 1],
  ['paid', 'Paid', (item) => item.status === 'paid'],
  ['void', 'Cancelled', (item) => item.status === 'void'],
  ['all', 'All', () => true],
];

function InvoiceList({ invoices, refreshPage }) {
  const [filter, setFilter] = useState(remember.filter);
  const [find, setFind] = useState('');
  const [shown, setShown] = useState(SHOW);
  const counts = Object.fromEntries(
    FILTERS.map(([key, , test]) => [key, invoices.filter(test).length]),
  );
  const test = FILTERS.find(([key]) => key === filter)[2];
  const word = find.trim().toLowerCase();
  const rows = invoices
    .filter(
      (item) =>
        test(item) &&
        (!word ||
          `${item.no} ${item.customer} ${item.billTo?.name || ''}`.toLowerCase().includes(word)),
    )
    .sort((one, two) =>
      isOpen(one) && isOpen(two)
        ? Date.parse(one.due) - Date.parse(two.due)
        : Date.parse(two.issued) - Date.parse(one.issued),
    );
  const pick = (key) => {
    remember.filter = key;
    setFilter(key);
    setShown(SHOW);
  };
  return (
    <div className="card bl-card" data-testid="invoice-list">
      <div className="bl-tools">
        <div className="chips" role="tablist" aria-label="Show invoices">
          {FILTERS.filter(([key]) => counts[key] > 0 || key === filter || key === 'all').map(
            ([key, text]) => (
              <button
                type="button"
                role="tab"
                aria-selected={filter === key}
                key={key}
                className={`chip${filter === key ? ' on' : ''}${key === 'late' && counts.late ? ' bad' : ''}`}
                onClick={() => pick(key)}
              >
                {text} <b>{counts[key]}</b>
              </button>
            ),
          )}
        </div>
        <input
          type="search"
          className="bl-find"
          placeholder="Find an invoice or store"
          aria-label="Find an invoice"
          value={find}
          onChange={(event) => {
            setFind(event.target.value);
            setShown(SHOW);
          }}
        />
      </div>
      {rows.length ? (
        <div className="bl-rows">
          {rows.slice(0, shown).map((item) => {
            const due = dueText(item);
            return (
              <div
                className={`bl-row${due.tone === 'late' ? ' late' : ''}`}
                key={item.id}
                data-testid="invoice-row"
              >
                <button
                  type="button"
                  className="bl-main"
                  onClick={() => invoiceView(item.id, refreshPage)}
                >
                  <b>{item.customer}</b>
                  <span className="muted small">
                    {item.no} · issued {fmtDay(item.issued)}
                  </span>
                </button>
                <b className="bl-amt">{money(item.total, item.currency)}</b>
                <span className={`bl-due ${due.tone}`}>{due.text}</span>
                <span className={`pill ${INV[item.status][1]}`}>{INV[item.status][0]}</span>
                {isOpen(item) ? (
                  <button
                    type="button"
                    className="btn s p"
                    onClick={() =>
                      isApprover() && item.status === 'sent'
                        ? payForm(item, refreshPage)
                        : invoiceView(item.id, refreshPage)
                    }
                  >
                    {item.status === 'draft' ? 'Send' : isApprover() ? 'Record payment' : 'Open'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn s"
                    onClick={() => invoiceView(item.id, refreshPage)}
                  >
                    {item.status === 'paid' ? 'Receipt' : 'Open'}
                  </button>
                )}
              </div>
            );
          })}
          {rows.length > shown ? (
            <button type="button" className="btn bl-more" onClick={() => setShown(shown + SHOW)}>
              Show {Math.min(SHOW, rows.length - shown)} more ({rows.length - shown} left)
            </button>
          ) : null}
        </div>
      ) : (
        <p className="muted" style={{ margin: '16px 4px 4px' }}>
          {word
            ? 'No invoice matches that.'
            : filter === 'open'
              ? 'No invoice is waiting for payment.'
              : 'Nothing here yet.'}
        </p>
      )}
    </div>
  );
}

export default function Billing() {
  const [tab, setTab] = useState(remember.tab);
  // every store's end date is read first, so the "needs an invoice" list knows them
  const state = usePage(async () => {
    await loadCustomers();
    await Promise.all(appState.customers.map((customer) => fetchStatus(customer.slug)));
    return api('GET', '/api/billing');
  });
  const wait = pending(state);
  if (wait) return wait;
  const { data } = state;
  const cur = data.currency;
  const go = (key) => {
    remember.tab = key;
    setTab(key);
  };
  const tabs = [
    ['invoices', 'Invoices', data.invoices.length],
    ['needs', 'Needs an invoice', data.needs.length],
    ...(isApprover() ? [['costs', 'Cloud costs', null]] : []),
  ];
  return (
    <>
      <div className="head">
        <div>
          <h1>Billing</h1>
          <p className="lead">Invoice a customer, check their payment, then send the receipt.</p>
        </div>
        <span className="sp" />
        {isApprover() ? (
          <button type="button" className="btn p" onClick={() => invoiceForm('', refresh)}>
            <Icon name="plus" />
            New invoice
          </button>
        ) : null}
      </div>
      <div className="bl-kpis">
        <button type="button" className="bl-kpi" onClick={() => go('invoices')}>
          <small>Waiting for payment</small>
          <b>{money(data.waiting.total, cur)}</b>
          <span className={data.waiting.overdue ? 'late' : ''}>
            {data.waiting.count
              ? `${plural(data.waiting.count, 'invoice')}${data.waiting.overdue ? `, ${data.waiting.overdue} overdue` : ''}`
              : 'Nothing is owed'}
          </span>
        </button>
        <button type="button" className="bl-kpi" onClick={() => go('needs')}>
          <small>Needs an invoice</small>
          <b>{data.needs.length}</b>
          <span>
            {data.needs.length
              ? 'Ending within 30 days, no invoice yet'
              : 'All renewals are covered'}
          </span>
        </button>
        <div className="bl-kpi">
          <small>Paid this month</small>
          <b>{money(data.paidThisMonth, cur)}</b>
          <span>Verified payments</span>
        </div>
      </div>
      {data.scoped ? (
        <div className="notice" style={{ marginBottom: 16 }}>
          You see the billing of the stores you set up. Admins handle invoices and payments.
        </div>
      ) : null}
      {!data.emailReady && isApprover() ? (
        <div className="notice warn" style={{ marginBottom: 16 }}>
          Emails are not set up yet, so invoices cannot be sent from here. Add your business details
          and email key in <Link to="/setup">Setup → Billing and emails</Link>. You can still create
          invoices and print them.
        </div>
      ) : null}
      <MobileTabs
        label="Show"
        items={tabs.map(([key, label, count]) => ({ key, label, count }))}
        active={tab}
        onPick={go}
      />
      <div className="tabs bl-tabs has-m" role="tablist">
        {tabs.map(([key, text, count]) => (
          <button
            type="button"
            role="tab"
            aria-selected={tab === key}
            key={key}
            className={tab === key ? 'on' : ''}
            onClick={() => go(key)}
          >
            {text}
            {count ? <i>{count}</i> : null}
          </button>
        ))}
      </div>
      {tab === 'invoices' ? <InvoiceList invoices={data.invoices} refreshPage={refresh} /> : null}
      {tab === 'needs' ? (
        data.needs.length ? (
          <NeedsInvoice needs={data.needs} cur={cur} />
        ) : (
          <div className="card muted">Every store that ends soon already has an invoice.</div>
        )
      ) : null}
      {tab === 'costs' && isApprover() ? <CloudCostCard /> : null}
    </>
  );
}
