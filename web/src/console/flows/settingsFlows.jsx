// The cards on a store's page that turn a feature on or off or change its limits, and the panels they open.
import React, { useState } from 'react';
import { api } from '../lib/api.js';
import { doJob } from '../lib/jobs.js';
import { forget, loadCustomers, meta, refresh } from '../state/store.js';
import Field from '../ui/Field.jsx';
import Select from '../ui/Select.jsx';
import { SideHead } from '../ui/dialogs.jsx';
import { panel, toast } from '../ui/ui.js';
import { act } from '../lib/act.js';
import { IntegrationsBox, LimitsBox, limitErr, TaxPicker } from './boxes.jsx';

// After a panel saved: the store's status is read again and the screen redraws.
async function saved(med) {
  forget(med.slug);
  await loadCustomers();
  refresh();
}
// Opens a settings panel; `done` is true when it saved.
async function openSettings(med, render) {
  const done = await panel(render);
  if (done) await saved(med);
}

// The bottom of every settings panel: a message line, Cancel and the save button.
function SavePanel({
  title,
  close,
  intro,
  children,
  run,
  validate,
  doneText,
  saveLabel = 'Save',
  actions,
}) {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const bad = validate?.();
    if (bad) {
      setMsg(bad);
      return;
    }
    setBusy(true);
    try {
      await run();
      toast(doneText);
      close(true);
    } catch (error) {
      setMsg(error.message);
      setBusy(false);
    }
  };
  return (
    <>
      <SideHead close={close}>
        <h2>{title}</h2>
      </SideHead>
      {intro ? <div className="muted small">{intro}</div> : null}
      {children}
      {msg ? (
        <div className="notice bad" style={{ whiteSpace: 'pre-wrap' }}>
          {msg}
        </div>
      ) : null}
      <div
        className={actions || 'row'}
        style={actions ? undefined : { justifyContent: 'flex-end' }}
      >
        <button type="button" className="btn" onClick={() => close(false)}>
          Cancel
        </button>
        <button type="button" className="btn p" disabled={busy} onClick={save}>
          {saveLabel}
        </button>
      </div>
    </>
  );
}

// ---- store limits -----------------------------------------------------------------------------------------------------
function LimitsPanel({ med, current, requests, close }) {
  const [object, setObject] = useState({
    maxRequestsPerDay: requests ? String(requests.max) : '',
    maxProducts: current ? String(current.maxProducts) : '',
    maxCategories: current ? String(current.maxCategories) : '',
    maxPromotions: current ? String(current.maxPromotions) : '',
    maxVariants: current?.maxVariants ? String(current.maxVariants) : '',
  });
  return (
    <SavePanel
      title={`${med.name}: limits`}
      close={close}
      intro="How much this store may hold. Lowering a limit never deletes anything: the store just cannot add more until it is under the limit."
      validate={() => limitErr(object)}
      run={() => doJob('POST', `/api/customers/${med.slug}/limits`, object)}
      doneText="Limits saved"
      saveLabel="Save limits"
    >
      <LimitsBox value={object} onChange={setObject} />
    </SavePanel>
  );
}
export const limitsFlow = (med, current, requests) =>
  openSettings(med, (close) => (
    <LimitsPanel med={med} current={current} requests={requests} close={close} />
  ));

// ---- couriers and online payments ---------------------------------------------------------------------------------------
function IntegrationsPanel({ med, current, close }) {
  const [value, setValue] = useState({
    couriers: !!current.couriers,
    courierList: [...(current.allowed || [])],
    payments: !!current.payments,
  });
  return (
    <SavePanel
      title={`${med.name}: couriers and payments`}
      close={close}
      intro="Turning something off never deletes bookings, payments or the owner’s saved account details."
      run={() =>
        doJob('POST', `/api/customers/${med.slug}/integrations`, {
          couriers: value.couriers,
          courierList: value.courierList,
          payments: value.payments,
        })
      }
      doneText="Couriers and payments saved"
      actions="actions"
    >
      <IntegrationsBox value={value} onChange={setValue} />
    </SavePanel>
  );
}
// (this one changes the card on screen, so the page is read again afterwards like the others)
export const integrationsFlow = (med, current) =>
  openSettings(med, (close) => <IntegrationsPanel med={med} current={current} close={close} />);

// ---- messages between shoppers and staff ----------------------------------------------------------------------------------
const REPLIES = [
  [
    'order',
    'About an order',
    'Thanks for writing to us about {order}. Please tell us what you need.',
  ],
  [
    'product',
    'About a product',
    'Thanks for your question. Please send the product name or link and what you would like to know.',
  ],
  ['other', 'Something else', 'Thanks for writing to us. Please tell us what you need.'],
];
function InboxPanel({ med, cur, close }) {
  const [enabled, setEnabled] = useState(!!cur.enabled);
  const [days, setDays] = useState(String(cur.retentionDays ?? 30));
  const [auto, setAuto] = useState({ order: '', product: '', other: '', ...(cur.auto || {}) });
  return (
    <SavePanel
      title={`${med.name}: messages`}
      close={close}
      intro="Lets signed-in shoppers write to the store and staff reply from the admin. It works inside the app only: no email is sent, and guests cannot write. Turning it off keeps the conversations; nobody can reach them until it is switched on again."
      run={() =>
        doJob('POST', `/api/customers/${med.slug}/inbox`, {
          enabled,
          retentionDays: days,
          auto,
        })
      }
      doneText="Messages saved"
    >
      <label className="opt">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        <span>
          <b>This store has messages</b>
        </span>
      </label>
      <label className="field">
        <span>Delete a closed conversation after (days)</span>
        <input
          type="number"
          min="0"
          max="365"
          value={days}
          style={{ width: 90 }}
          onChange={(event) => setDays(event.target.value)}
        />
        <div className="small muted">0 deletes it as soon as staff close it.</div>
      </label>
      <h3>Automatic first reply</h3>
      <div className="muted small">
        Sent once, right after a shopper starts a conversation, depending on what they say it is
        about. Leave a box empty to use the built-in wording. In the order text, {'{order}'} becomes
        the order number the shopper gave, or &quot;your order&quot;.
      </div>
      {REPLIES.map(([key, label, example]) => (
        <label className="field" key={key}>
          <span>{label}</span>
          <textarea
            rows={5}
            maxLength={1500}
            placeholder={example}
            value={auto[key]}
            onChange={(event) => setAuto({ ...auto, [key]: event.target.value })}
          />
        </label>
      ))}
    </SavePanel>
  );
}
export const inboxFlow = (med, cur) =>
  openSettings(med, (close) => <InboxPanel med={med} cur={cur} close={close} />);

// ---- prescriptions (pharmacies) ---------------------------------------------------------------------------------------------
function RxPanel({ med, cur, close }) {
  const [enabled, setEnabled] = useState(!!cur);
  return (
    <SavePanel
      title={`${med.name}: prescriptions`}
      close={close}
      intro="Lets a pharmacy flag products that need a prescription, collect prescriptions online and at the till, and have pharmacists review them. Turning it off keeps prescriptions and pharmacists; the flags stop applying."
      run={() => doJob('POST', `/api/customers/${med.slug}/rx`, { enabled })}
      doneText="Prescriptions saved"
    >
      <label className="opt">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        <span>
          <b>This store handles prescriptions</b>
        </span>
      </label>
    </SavePanel>
  );
}
export const rxFlow = (med, cur) =>
  openSettings(med, (close) => <RxPanel med={med} cur={cur} close={close} />);

// ---- restaurant ---------------------------------------------------------------------------------------------------------------
function RestaurantPanel({ med, cur, close }) {
  const [enabled, setEnabled] = useState(!!cur);
  return (
    <SavePanel
      title={`${med.name}: restaurant`}
      close={close}
      intro="Makes this a restaurant: a menu instead of stock. Items are available or not available (no counting), the store gets a Menu page to mark what has run out and to open or close the kitchen, and shoppers see how long an order takes. Turning it on makes every item that has stock available. Turning it off keeps the menu; set real stock again under Products."
      run={() => doJob('POST', `/api/customers/${med.slug}/restaurant`, { enabled })}
      doneText="Restaurant saved"
    >
      <label className="opt">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        <span>
          <b>This store is a restaurant</b>
        </span>
      </label>
    </SavePanel>
  );
}
export const restaurantFlow = (med, cur) =>
  openSettings(med, (close) => <RestaurantPanel med={med} cur={cur} close={close} />);

// ---- appointments -------------------------------------------------------------------------------------------------------------
function AppointmentsPanel({ med, cur, close }) {
  const [enabled, setEnabled] = useState(!!cur);
  return (
    <SavePanel
      title={`${med.name}: appointments`}
      close={close}
      intro="Lets customers book a service at a time with a person (a stylist, a technician, a doctor). The store gets Calendar and Team and services pages, shoppers get a booking page, and bookings are ordinary orders, so payments, emails and reports work as they do now. Turning it off stops new bookings; the people, hours and existing bookings are kept."
      run={() => doJob('POST', `/api/customers/${med.slug}/appointments`, { enabled })}
      doneText="Appointments saved"
    >
      <label className="opt">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        <span>
          <b>This store takes appointments</b>
        </span>
      </label>
    </SavePanel>
  );
}
export const appointmentsFlow = (med, cur) =>
  openSettings(med, (close) => <AppointmentsPanel med={med} cur={cur} close={close} />);

// ---- time slots ---------------------------------------------------------------------------------------------------------------
function SlotsPanel({ med, cur, close }) {
  const [enabled, setEnabled] = useState(!!cur);
  return (
    <SavePanel
      title={`${med.name}: time slots`}
      close={close}
      intro="Lets shoppers choose a day and a time window for delivery or pickup. The store sets its own weekly windows and how many orders each takes. Turning it off keeps that setup and the booked orders; the page disappears from the admin and the checkout."
      run={() => doJob('POST', `/api/customers/${med.slug}/slots`, { enabled })}
      doneText="Time slots saved"
    >
      <label className="opt">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        <span>
          <b>This store offers time slots</b>
        </span>
      </label>
    </SavePanel>
  );
}
export const slotsFlow = (med, cur) =>
  openSettings(med, (close) => <SlotsPanel med={med} cur={cur} close={close} />);

// ---- features with an on/off switch and a limit: warehouses, the till, the team, branches -----------------------------
const COUNTED = {
  warehouses: {
    path: 'warehouses',
    title: 'Warehouses and stock',
    panelTitle: 'warehouses and stock',
    heading: 'This store has warehouses',
    label: 'How many warehouses it may have',
    noun: 'warehouses',
    saved: 'Warehouses saved',
    intro:
      'Adds a central warehouse (and more), stock requests and transfers between places, batches with expiry dates, write-offs with approval, stock counts and stock reports. Once on, stock can no longer be typed in. Turning it off keeps everything recorded.',
  },
  pos: {
    path: 'pos',
    panelTitle: 'till (POS)',
    heading: 'This store has a till',
    label: 'How many cashiers it may have',
    noun: 'cashiers',
    saved: 'Till saved',
    intro:
      'The till is a counter screen for cashiers: scan or search items, take cash, card or wallet payments, print receipts, run shifts and refunds. Turning it off keeps cashiers, shifts and sales.',
  },
  team: {
    path: 'team',
    panelTitle: 'team',
    heading: 'This store has a team',
    label: 'How many staff it may have',
    noun: 'staff',
    saved: 'Team saved',
    intro:
      'A team lets the owner add staff with their own admin login. Each person gets an email to choose a password, and the owner decides what they may view, edit (prices, variants, stock...) and delete, and can revoke access at any time. Turning it off keeps the staff; their logins stop working.',
  },
  branches: {
    path: 'branches',
    panelTitle: 'branches',
    heading: 'This store has branches',
    label: 'How many branches it may have',
    noun: 'branches',
    saved: 'Branches saved',
    intro:
      'Branches are physical stores. Customers choose delivery or pickup; each order goes to the nearest branch that has the items. Turning it off never deletes branches or orders.',
  },
};
function CountPanel({ med, cur, kind, close }) {
  const config = COUNTED[kind];
  const [enabled, setEnabled] = useState(!!cur.enabled);
  const [max, setMax] = useState(cur.max ? String(cur.max) : '');
  return (
    <SavePanel
      title={`${med.name}: ${config.panelTitle}`}
      close={close}
      intro={config.intro}
      validate={() =>
        enabled && max !== '' && !/^\d{1,7}$/.test(max)
          ? `The number of ${config.noun} must be a whole number (0 for no limit).`
          : ''
      }
      run={() =>
        doJob('POST', `/api/customers/${med.slug}/${config.path}`, {
          enabled,
          max: max === '' ? 0 : max,
        })
      }
      doneText={config.saved}
    >
      <label className="opt">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        <span>
          <b>{config.heading}</b>
        </span>
      </label>
      <Field label={config.label}>
        <input
          type="text"
          inputMode="numeric"
          placeholder="0 = no limit"
          value={max}
          disabled={!enabled}
          onChange={(event) => setMax(event.target.value.trim())}
        />
      </Field>
    </SavePanel>
  );
}
const countFlow = (kind) => (med, cur) =>
  openSettings(med, (close) => <CountPanel med={med} cur={cur} kind={kind} close={close} />);
export const warehouseFlow = countFlow('warehouses');
export const posFlow = countFlow('pos');
export const teamFlow = countFlow('team');
export const branchesFlow = countFlow('branches');

// ---- sales tax --------------------------------------------------------------------------------------------------------------
function TaxPanel({ med, cur, close }) {
  const [value, setValue] = useState({
    mode: cur.mode || 'none',
    province: cur.province || '',
    rate: '',
  });
  return (
    <SavePanel
      title={`${med.name}: sales tax`}
      close={close}
      intro="Goods carry the federal sales tax (FBR). Services carry a provincial tax, collected by Punjab, Sindh, Khyber Pakhtunkhwa, Balochistan or, in Islamabad, the FBR. The choice changes the admin: provincial stores get a Sales tax page and no FBR page. Changing it does not alter orders already placed."
      run={() =>
        doJob('POST', `/api/customers/${med.slug}/tax`, {
          mode: value.mode,
          province: value.mode === 'provincial' ? value.province : undefined,
        })
      }
      doneText="Sales tax saved"
    >
      <TaxPicker value={value} onChange={setValue} />
    </SavePanel>
  );
}
export const taxFlow = (med, cur) =>
  openSettings(med, (close) => <TaxPanel med={med} cur={cur} close={close} />);

// ---- FBR invoicing -----------------------------------------------------------------------------------------------------------
const FBR_MODES = [
  { value: 'mock', label: 'Practice (nothing leaves the store)' },
  { value: 'sandbox', label: 'FBR sandbox (test token)' },
  { value: 'production', label: 'FBR production (live token)' },
];
function FbrPanel({ med, cur, close }) {
  const tk = cur.tokens || {};
  const [enabled, setEnabled] = useState(!!cur.enabled);
  const [mode, setMode] = useState(cur.mode || 'mock');
  const [sandbox, setSandbox] = useState('');
  const [production, setProduction] = useState('');
  const [fee, setFee] = useState(String(cur.fee || 0));
  return (
    <SavePanel
      title={`${med.name}: FBR invoicing`}
      close={close}
      intro="Sends each till sale to FBR Digital Invoicing and prints the FBR invoice number and QR code on the receipt. Practice mode uses a built-in stand-in for FBR so you can try everything without a token. Tokens are kept as secret settings, never in the database."
      run={() =>
        doJob('POST', `/api/customers/${med.slug}/fbr`, {
          fee,
          enabled,
          mode,
          sandboxToken: sandbox || undefined,
          productionToken: production || undefined,
        })
      }
      doneText="FBR saved"
    >
      <label className="opt">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        <span>
          <b>Send this store’s sales to FBR</b>
        </span>
      </label>
      {enabled ? (
        <div className="form">
          <Field label="Mode">
            <Select value={mode} label="Mode" block options={FBR_MODES} onChange={setMode} />
          </Field>
          {mode === 'mock' ? (
            <div className="notice">
              Practice mode needs no token. A built-in stand-in answers for FBR, so you can try
              sales, refunds and retries safely.
            </div>
          ) : null}
          {mode === 'sandbox' ? (
            <Field label="Sandbox token">
              <input
                type="password"
                autoComplete="off"
                placeholder={tk.sandbox ? 'Saved. Type to replace' : 'Paste the sandbox token'}
                value={sandbox}
                onChange={(event) => setSandbox(event.target.value.trim())}
              />
            </Field>
          ) : null}
          {mode === 'production' ? (
            <Field label="Production token">
              <input
                type="password"
                autoComplete="off"
                placeholder={
                  tk.production ? 'Saved. Type to replace' : 'Paste the production token'
                }
                value={production}
                onChange={(event) => setProduction(event.target.value.trim())}
              />
            </Field>
          ) : null}
          <label>
            FBR fee added to every sale (Rs.)
            <div className="row" style={{ alignItems: 'center', gap: 8 }}>
              <input
                type="number"
                inputMode="numeric"
                style={{ width: 110, textAlign: 'right' }}
                min={0}
                step={1}
                value={fee}
                onChange={(event) => setFee(event.target.value)}
              />
              <span className="muted small">rupees per sale</span>
            </div>
          </label>
          <div className="muted small">
            Pakistan charges the buyer Rs. 1 per invoice. Enter 1 and the till adds it to every sale
            as its own line on the receipt; 0 adds nothing.
          </div>
        </div>
      ) : null}
    </SavePanel>
  );
}
export const fbrFlow = (med, cur) =>
  openSettings(med, (close) => <FbrPanel med={med} cur={cur} close={close} />);

// ---- small actions ----------------------------------------------------------------------------------------------------------
export const stopFlow = (med) =>
  act(() => api('POST', `/api/customers/${med.slug}/stop`, {}), `${med.name} stopped`);

// ---- WhatsApp order messages: switched on per store; the store pays for credits (one credit = one message) --------------------
const whole = (value) => Math.floor(Number(String(value).replace(/,/g, '')) || 0);
const when = (iso) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
function WhatsappPanel({ med, cur, close }) {
  const price = Number(meta.settings?.wa_credit_price) || 0;
  const currency = meta.settings?.bill_currency || 'Rs.';
  const [enabled, setEnabled] = useState(!!cur.enabled);
  const [paid, setPaid] = useState('');
  const [credits, setCredits] = useState('');
  const [note, setNote] = useState('');
  const [typed, setTyped] = useState(false); // the credits were typed by hand: stop working them out from the amount
  const payChange = (value) => {
    setPaid(value);
    if (!typed && price > 0) setCredits(value ? String(Math.floor(Number(value) / price)) : '');
  };
  const adding = whole(credits);
  return (
    <SavePanel
      title={`${med.name}: WhatsApp messages`}
      close={close}
      intro="Sends WhatsApp order messages (confirmed, shipped, delivered) to shoppers who ask for them. The store pays for the messages by buying credits from you. Turning it off keeps the credits and the message log; the page disappears from the admin and no messages go out."
      validate={() =>
        credits !== '' && adding < 1 ? 'Credits must be a whole number, 1 or more.' : ''
      }
      run={() =>
        doJob('POST', `/api/customers/${med.slug}/whatsapp`, {
          enabled,
          ...(adding
            ? { credits: adding, paid: paid === '' ? undefined : Number(paid), note }
            : {}),
        })
      }
      doneText={adding ? `${adding} credits added` : 'WhatsApp saved'}
    >
      <label className="opt">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        <span>
          <b>This store sends WhatsApp order messages</b>
        </span>
      </label>
      <div className="card" style={{ margin: 0 }} data-testid="wa-credits">
        <b>Credits: {cur.balance} left</b>
        <div className="small muted">
          {cur.month ? `${cur.month}: ` : ''}
          {cur.carried} carried over from earlier months, {cur.added} added, {cur.used} used. One
          credit is one message. Credits never run out at month end; what is left carries over.
        </div>
      </div>
      <h3 style={{ margin: '4px 0 0' }}>Add credits</h3>
      <div className="small muted">
        Use this when the store has paid you.
        {price > 0
          ? ` One credit costs ${currency} ${price}, so the amount paid works out the credits.`
          : ' Set the price of a credit in Setup to work them out from the amount.'}
      </div>
      <div className="two">
        <Field label={`Amount paid (${currency})`}>
          <input
            type="number"
            min="0"
            inputMode="decimal"
            value={paid}
            onChange={(event) => payChange(event.target.value)}
          />
        </Field>
        <Field label="Credits to add">
          <input
            type="number"
            min="0"
            inputMode="numeric"
            value={credits}
            onChange={(event) => {
              setTyped(true);
              setCredits(event.target.value);
            }}
          />
        </Field>
      </div>
      <Field label="Note (optional)">
        <input
          maxLength={200}
          placeholder="Bank transfer 18 Dec"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      {cur.recent?.length ? (
        <div className="small">
          <b>Latest changes</b>
          {cur.recent.map((item) => (
            <div key={item.created_at + item.kind + item.credits} className="muted">
              {when(item.created_at)} ·{' '}
              {item.kind === 'topup'
                ? 'Added'
                : item.kind === 'use'
                  ? 'Message sent'
                  : item.kind === 'refund'
                    ? 'Refunded'
                    : 'Adjusted'}{' '}
              {item.credits > 0 ? `+${item.credits}` : item.credits}
              {item.paid ? ` (${currency} ${item.paid})` : ''}
              {item.note ? ` · ${item.note}` : ''}
            </div>
          ))}
        </div>
      ) : null}
    </SavePanel>
  );
}
export const whatsappFlow = (med, cur) =>
  openSettings(med, (close) => <WhatsappPanel med={med} cur={cur} close={close} />);
