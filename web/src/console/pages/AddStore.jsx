import React, { useEffect, useReducer, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { fmtDay, formatPhone } from '../lib/format.js';
import { track } from '../lib/jobs.js';
import { loadCustomers, meta } from '../state/store.js';
import {
  COURIER_NAMES,
  IntegrationsBox,
  LimitsBox,
  TaxPicker,
  limitErr,
  limitWord,
  taxLabel,
  taxRateOf,
} from '../flows/boxes.jsx';
import { contractDetails } from '../flows/contractFlows.jsx';
import { PgSource } from '../flows/lifecycle.jsx';
import Field, { Radio } from '../ui/Field.jsx';
import Select from '../ui/Select.jsx';
import { confirmBox, copyText, failBox } from '../ui/dialogs.jsx';
import { toast } from '../ui/ui.js';

// The wizard keeps its answers while the person looks at another page and comes back.
const wizard = { step: 0, f: null, done: null };
const estIn = { visitorsPerDay: '300', ordersPerDay: '20', photosPerProduct: '3' }; // guesses the person can change

function freshForm() {
  const st = meta.settings;
  return {
    limits: { maxProducts: '', maxCategories: '', maxPromotions: '', maxRequestsPerDay: '' },
    branches: false,
    maxBranches: '',
    warehouses: false,
    maxWarehouses: '',
    pos: false,
    maxCashiers: '',
    fbr: false,
    fbrMode: 'mock',
    rx: false,
    restaurant: false,
    team: false,
    maxStaff: '',
    slots: false,
    appointments: false,
    inbox: false,
    whatsapp: false,
    couriers: false,
    courierList: ['postex', 'tcs', 'leopards'],
    payments: false,
    tax: { mode: 'none', province: '', rate: '' },
    name: '',
    email: '',
    adminName: '',
    months: 12,
    plan: '',
    preset: meta.presets[0]?.id || 'general',
    where: 'live',
    pg: { neon: true, url: '' },
    publish: true,
    own: true,
    contract: null,
    support: {
      name: st.support_name || '',
      email: st.support_email || '',
      phone: st.support_phone || '',
      whatsapp: st.support_whatsapp || '',
    },
  };
}
function endDate(months) {
  const date = new Date();
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
  return date.toISOString();
}
const STEPS = [
  'The store',
  'Subscription and look',
  'Modules',
  'Limits',
  'Where it runs',
  'Support contact',
  'Review',
];
const LAST = STEPS.length - 1;

// What the store should cost on Cloudflare each month, from the limits and a few guesses about how busy it will be
function CostCard({ file }) {
  const [out, setOut] = useState(null); // {data} or {error}
  const [guess, setGuess] = useState(estIn);
  const key = JSON.stringify([guess, file.limits.maxProducts, file.limits.maxRequestsPerDay]);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const data = await api('POST', '/api/estimate', {
          visitorsPerDay: guess.visitorsPerDay,
          ordersPerDay: guess.ordersPerDay,
          photosPerProduct: guess.photosPerProduct,
          products: +file.limits.maxProducts || 500,
          maxRequestsPerDay: +file.limits.maxRequestsPerDay || 0,
        });
        if (live) setOut({ data });
      } catch (error) {
        if (live) setOut({ error: error.message });
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const usd = (number) => `$${number.toFixed(2)}`;
  const set = (name, value) => {
    estIn[name] = value.trim();
    setGuess({ ...estIn });
  };
  const box = (label, name) => (
    <Field label={label}>
      <input
        type="text"
        inputMode="numeric"
        value={guess[name]}
        onChange={(event) => set(name, event.target.value)}
      />
    </Field>
  );
  let result = (
    <div data-testid="cost-estimate" className="muted">
      Working it out…
    </div>
  );
  if (out?.error)
    result = (
      <div
        data-testid="cost-estimate"
        className="muted"
      >{`Could not work out an estimate: ${out.error}`}</div>
    );
  else if (out?.data) {
    const { data } = out;
    result = (
      <div data-testid="cost-estimate">
        <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
          <div>
            <div className="small muted">Adds to your Cloudflare bill</div>
            <div
              className="stat"
              style={{ fontSize: '1.6rem' }}
            >{`${usd(data.added.total)} a month`}</div>
          </div>
          <div>
            <div className="small muted">As your only store</div>
            <div
              className="stat"
              style={{ fontSize: '1.6rem' }}
            >{`${usd(data.alone.total)} a month`}</div>
          </div>
        </div>
        <p className="small" style={{ margin: '10px 0 0', lineHeight: 1.6 }}>
          {`Shop and admin ${usd(data.added.workers)} · database ${usd(data.added.database)} · photos ${usd(data.added.photos)}. “Adds to” is this store's usage at list prices, once your account's free allowances are used up. “Only store” includes the $${data.alone.plan} monthly plan, which all your stores share.`}
        </p>
        {data.usage.capped ? (
          <p className="small" style={{ margin: '6px 0 0' }}>
            {data.atLimit
              ? `At the daily limit of ${(+file.limits.maxRequestsPerDay).toLocaleString('en-US')} requests, every day: at most ${usd(data.atLimit.added)} a month added (${usd(data.atLimit.alone)} as your only store). Shoppers above the limit are turned away.`
              : 'No daily request limit is set, so a busy month or an attack is not capped. Set one above to put a ceiling on the cost.'}
          </p>
        ) : null}
        <p className="small muted" style={{ margin: '6px 0 0' }}>
          {`About ${data.usage.requestsPerMonth.toLocaleString('en-US')} server calls a month. Prices checked ${data.pricesChecked}; domain names and Cloudflare tax are not included. An estimate only: the real amount is in Cloudflare → Billing.`}
        </p>
      </div>
    );
  }
  return (
    <div className="form">
      <h2 style={{ margin: 0 }}>Estimated Cloudflare cost</h2>
      <div className="two">
        {box('Visitors a day', 'visitorsPerDay')}
        {box('Orders a day', 'ordersPerDay')}
      </div>
      {box('Photos per product', 'photosPerProduct')}
      {result}
    </div>
  );
}

// a yes/no module; what depends on another is greyed out until that one is on
function Mod({ title, desc, field, file, change, off = '', after = null }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <label className="opt" style={off ? { opacity: 0.55 } : undefined}>
        <input
          type="checkbox"
          checked={!!file[field] && !off}
          disabled={!!off}
          data-testid={`mod-${field}`}
          onChange={(event) => change({ [field]: event.target.checked })}
        />
        <span>
          <b>{title}</b>
          <span className="muted">{off || desc}</span>
        </span>
      </label>
      {file[field] && !off ? after : null}
    </div>
  );
}

function Steps({ step, file, change, needsContract }) {
  const [, redraw] = useReducer((count) => count + 1, 0);
  const bind = (obj, key, attrs = {}, fix = null) => (
    <input
      {...attrs}
      value={obj[key]}
      onChange={(event) => {
        obj[key] = fix ? fix(event.target.value) : event.target.value; // a phone number gets its spaces
        change({});
      }}
    />
  );
  const cascade = (next) => {
    const merged = { ...file, ...next };
    if (!merged.branches) {
      merged.warehouses = false;
      merged.pos = false;
    }
    if (!merged.pos || merged.tax.mode === 'provincial') merged.fbr = false;
    return merged;
  };
  const apply = (next) => change(cascade(next));
  if (step === 0)
    return (
      <div className="form">
        <div className="two">
          <Field label="Store name">
            {bind(file, 'name', {
              placeholder: 'e.g. Acme Traders',
              maxLength: 60,
              autoFocus: true,
            })}
          </Field>
          <Field label="Admin email">
            {bind(file, 'email', { type: 'email', placeholder: 'owner@acme.pk' })}
          </Field>
        </div>
        <Field label="Owner's name">
          {bind(file, 'adminName', { placeholder: 'e.g. Ali Raza' })}
          <small>Optional. Shown in the admin greeting.</small>
        </Field>
      </div>
    );
  if (step === 1)
    return (
      <div className="form">
        <div>
          <h2>First subscription period</h2>
          <div className="periods">
            {[3, 6, 12, 24].map((item) => (
              <label key={item}>
                <div className="opt">
                  <input
                    type="radio"
                    name="per"
                    checked={file.months === item}
                    onChange={() => change({ months: item })}
                  />
                  <b>{item}</b>
                  <span className="muted">months</span>
                </div>
              </label>
            ))}
          </div>
        </div>
        <Field label="Plan label">
          {bind(file, 'plan', { placeholder: 'e.g. Yearly' })}
          <small>Optional. Shown next to the validity date.</small>
        </Field>
        <div>
          <h2>What kind of store?</h2>
          <div className="choice">
            {meta.presets.map((preset) => (
              <Radio
                key={preset.id}
                name="preset"
                value={preset.id}
                title={preset.name}
                desc={preset.description}
                checked={file.preset === preset.id}
                onChange={() =>
                  change({
                    preset: preset.id,
                    ...(preset.id === 'restaurant' ? { restaurant: true } : {}),
                  })
                }
              />
            ))}
          </div>
        </div>
      </div>
    );
  if (step === 2) {
    const needBranches = file.branches ? '' : 'Needs branches. Switch on branches first.';
    let fbrOff = '';
    if (!file.pos) fbrOff = 'Needs the till. Switch on the till first.';
    else if (file.tax.mode === 'provincial')
      fbrOff = 'Not for provincial tax. Choose federal or no sales tax above.';
    return (
      <div className="form">
        <p className="muted" style={{ margin: 0 }}>
          Switch on only what this customer pays for. Anything left off is hidden from their shop
          and admin, and you can change it later from the store page.
        </p>
        <div>
          <h2>Sales tax</h2>
          <TaxPicker value={file.tax} onChange={(tax) => apply({ tax })} />
        </div>
        <div>
          <h2>Shops and stock</h2>
          <Mod
            title="Branches"
            desc="Physical outlets (a pharmacy chain, say): shoppers choose delivery or pickup and each order goes to the nearest branch that has the items. Off means an online-only store."
            field="branches"
            file={file}
            change={apply}
          />
          <Mod
            title="Warehouses and the stock ledger"
            desc="Stock moves only through receiving, transfers, write-offs and counts. Branch managers request stock from a warehouse, and the warehouse manager approves it."
            field="warehouses"
            file={file}
            change={apply}
            off={needBranches}
          />
          <Mod
            title="Till and cashiers"
            desc="The point of sale for branches: cashier logins with PINs, shifts, receipts, refunds and held sales."
            field="pos"
            file={file}
            change={apply}
            off={needBranches}
          />
          <Mod
            title="FBR digital invoicing"
            desc="Till sales are reported to the FBR with an invoice number and QR code. The owner adds the NTN and the point-of-sale IDs, and you add the FBR tokens later from the store page."
            field="fbr"
            file={file}
            change={apply}
            off={fbrOff}
            after={
              <div style={{ margin: '6px 0 10px 28px' }}>
                <Field label="Start in">
                  <Select
                    value={file.fbrMode}
                    label="FBR mode"
                    block
                    options={[
                      { value: 'mock', label: 'Test mode (nothing is sent to the FBR)' },
                      { value: 'sandbox', label: 'FBR sandbox' },
                      { value: 'production', label: 'FBR production (real invoices)' },
                    ]}
                    onChange={(fbrMode) => change({ fbrMode })}
                  />
                </Field>
              </div>
            }
          />
          <Mod
            title="Pharmacy prescriptions"
            desc="Products can need a prescription. Customers upload one, and a pharmacist approves it before the order is confirmed."
            field="rx"
            file={file}
            change={apply}
          />
          <Mod
            title="Restaurant"
            desc="A menu instead of stock. Items are available or not available, the store can open or close its kitchen, and shoppers see how long an order takes."
            field="restaurant"
            file={file}
            change={apply}
          />
        </div>
        <div>
          <h2>Appointments and time slots</h2>
          <Mod
            title="Appointments"
            desc="For salons, spas and other services booked at a time with a person: customers pick a service, a person and a time at /book. The store adds its people, hours and services itself."
            field="appointments"
            file={file}
            change={apply}
          />
          <Mod
            title="Time slots"
            desc="Shoppers choose a delivery or pickup window at checkout. The store sets its weekly windows in the admin."
            field="slots"
            file={file}
            change={apply}
          />
        </div>
        <div>
          <h2>Staff and customer messages</h2>
          <Mod
            title="Team (staff logins)"
            desc="The owner can give staff their own admin logins, each with their own permissions."
            field="team"
            file={file}
            change={apply}
          />
          <Mod
            title="Messages"
            desc="Shoppers write to the store from their account and staff answer in Admin → Messages. Closed conversations are deleted after 30 days; the store can change that."
            field="inbox"
            file={file}
            change={apply}
          />
          <Mod
            title="WhatsApp order messages"
            desc="Order messages go to shoppers who ask for them, paid for with credits (one credit is one message). It starts with none: add the credits the customer buys from the store page afterwards."
            field="whatsapp"
            file={file}
            change={apply}
          />
        </div>
        <div>
          <h2>Couriers and payments</h2>
          <IntegrationsBox
            value={file}
            onChange={(next) =>
              change({
                couriers: next.couriers,
                courierList: next.courierList,
                payments: next.payments,
              })
            }
          />
        </div>
      </div>
    );
  }
  if (step === 3) {
    const num = (label, key, hint) => (
      <Field label={label} key={key}>
        <input
          type="text"
          inputMode="numeric"
          placeholder="0 = no limit"
          value={file[key]}
          data-testid={`limit-${key}`}
          onChange={(event) => change({ [key]: event.target.value.trim() })}
        />
        {hint ? <small>{hint}</small> : null}
      </Field>
    );
    const extra = [
      file.branches ? num('Branches', 'maxBranches', 'How many outlets it may add.') : null,
      file.warehouses ? num('Warehouses', 'maxWarehouses') : null,
      file.pos ? num('Cashiers', 'maxCashiers', 'Cashier logins for the till.') : null,
      file.team ? num('Staff logins', 'maxStaff', 'How many staff the owner may add.') : null,
    ].filter(Boolean);
    return (
      <div className="form">
        <div>
          <h2>What the store may hold and serve</h2>
          <LimitsBox value={file.limits} onChange={(limits) => change({ limits })} />
        </div>
        {extra.length ? (
          <div>
            <h2>Limits for the modules you switched on</h2>
            <div className="two">{extra}</div>
          </div>
        ) : null}
        <CostCard file={file} />
      </div>
    );
  }
  if (step === 4)
    return (
      <div className="form">
        <div className="choice">
          <Radio
            name="where"
            value="live"
            title="Live on Cloudflare"
            desc="The real thing. Creates the database and a web address for the shop."
            checked={file.where === 'live'}
            onChange={() => change({ where: 'live' })}
          />
          <Radio
            name="where"
            value="pg"
            title="Live, with a Postgres database"
            desc="The same, but the data lives in your Postgres (Neon)."
            checked={file.where === 'pg'}
            onChange={() => change({ where: 'pg' })}
          />
          {meta.cloud ? null : (
            <Radio
              name="where"
              value="practice"
              title="Practice on this computer"
              desc="For trying things out. Nothing goes online. Only one practice store can exist at a time."
              checked={file.where === 'practice'}
              onChange={() => change({ where: 'practice' })}
            />
          )}
        </div>
        {file.where === 'pg' ? (
          <PgSource
            value={file.pg}
            onChange={(pg) => {
              change({ pg });
              redraw();
            }}
          />
        ) : null}
        {file.where === 'practice' ? null : (
          <label className="opt">
            <input
              type="checkbox"
              checked={file.publish}
              onChange={(event) => change({ publish: event.target.checked })}
            />
            <span>
              <b>Publish the shop right away</b>
              <span className="muted">
                Turn off to set everything up now and publish later with &quot;Update this
                store&quot;.
              </span>
            </span>
          </label>
        )}
        {file.where !== 'practice' &&
        file.publish &&
        meta.settings.domain &&
        meta.settings.cfTokenSet ? (
          <label className="opt">
            <input
              type="checkbox"
              checked={file.own}
              onChange={(event) => change({ own: event.target.checked })}
            />
            <span>
              <b>{`Own address under ${meta.settings.domain}`}</b>
              <span className="muted">
                Gives the shop its own address and turns on human verification (Turnstile).
              </span>
            </span>
          </label>
        ) : null}
      </div>
    );
  if (step === 5)
    return (
      <div className="form">
        <p className="muted" style={{ margin: 0 }}>
          Shown to this customer&apos;s admin when their subscription ends. Your defaults are in
          Setup.
        </p>
        <div className="two">
          <Field label="Name">{bind(file.support, 'name', { placeholder: 'Support name' })}</Field>
          <Field label="Email">
            {bind(file.support, 'email', { placeholder: 'help@yourcompany.com' })}
          </Field>
        </div>
        <div className="two">
          <Field label="Phone">
            {bind(
              file.support,
              'phone',
              { type: 'tel', inputMode: 'tel', maxLength: 20, placeholder: '0300 1234567' },
              formatPhone,
            )}
          </Field>
          <Field label="WhatsApp">
            {bind(
              file.support,
              'whatsapp',
              { type: 'tel', inputMode: 'tel', maxLength: 20, placeholder: '+92 300 1234567' },
              (text) => formatPhone(text, { international: true }),
            )}
          </Field>
        </div>
      </div>
    );
  return (
    <div className="form">
      <p className="muted" style={{ margin: 0 }}>
        Check the summary on the right, then set it up.
      </p>
      {needsContract ? (
        <div className="notice">
          {file.contract
            ? `Contract details are filled in (${file.contract.ownerName}). `
            : 'This store needs a contract. Fill in the owner, package and timeline first. '}
          <button
            type="button"
            className="btn s"
            data-testid="wizard-contract-details"
            onClick={() =>
              contractDetails({
                name: file.name.trim() || 'the new store',
                saveLabel: 'Save details',
                introducer: {
                  kind: { manager: 'partner', admin: 'admin' }[meta.me.role] || 'company',
                  name: meta.me.role === 'owner' ? '' : meta.me.email,
                },
                onDone: (typed) => change({ contract: typed }),
              })
            }
          >
            {file.contract ? 'Change contract details' : 'Fill in contract details'}
          </button>
        </div>
      ) : null}
      {!file.support.email && !file.support.phone && !file.support.whatsapp ? (
        <div className="notice warn">
          No support contact is set, so this customer would see no way to reach you when their
          subscription ends.
        </div>
      ) : null}
      <div className="notice">
        {file.where === 'practice'
          ? 'A practice store is created on this computer. Nothing goes online.'
          : `This creates the store's own database${file.publish ? ' and publishes the shop' : ''}. It takes a minute or two.`}
      </div>
    </div>
  );
}

function Summary({ file, needsContract }) {
  const row = (key, value) => [<dt key={`t${key}`}>{key}</dt>, <dd key={`d${key}`}>{value}</dd>];
  const modules =
    [
      file.branches ? `Branches (${limitWord(+(file.maxBranches || 0))})` : '',
      file.warehouses ? `Warehouses (${limitWord(+(file.maxWarehouses || 0))})` : '',
      file.pos ? `Till (${limitWord(+(file.maxCashiers || 0))} cashiers)` : '',
      file.fbr ? `FBR (${file.fbrMode})` : '',
      file.rx ? 'Prescriptions' : '',
      file.restaurant ? 'Restaurant' : '',
      file.appointments ? 'Appointments' : '',
      file.slots ? 'Time slots' : '',
      file.team ? `Team (${limitWord(+(file.maxStaff || 0))} staff)` : '',
      file.inbox ? 'Messages' : '',
      file.whatsapp ? 'WhatsApp messages' : '',
    ]
      .filter(Boolean)
      .join(', ') || 'None: online store only';
  return (
    <div className="summary">
      <div className="nm">{file.name.trim() || 'New store'}</div>
      <dl>
        {row('Admin', file.email || '–')}
        {needsContract
          ? row(
              'Contract',
              file.contract
                ? `${file.contract.ownerName}, ${file.contract.commission || 0}% commission`
                : 'details not filled in yet',
            )
          : null}
        {row('Valid until', `${fmtDay(endDate(file.months))} (${file.months} months)`)}
        {row('Look', meta.presets.find((preset) => preset.id === file.preset)?.name || file.preset)}
        {row(
          'Limits',
          limitErr(file.limits)
            ? 'not set yet'
            : `${limitWord(+file.limits.maxProducts)} products · ${limitWord(+file.limits.maxCategories)} categories · ${limitWord(+file.limits.maxPromotions)} promotions · ${limitWord(+(file.limits.maxRequestsPerDay || 0))} requests a day`,
        )}
        {row('Modules', modules)}
        {row('Sales tax', taxLabel({ ...file.tax, rate: taxRateOf(file.tax) }))}
        {row(
          'Couriers',
          file.couriers
            ? file.courierList.map((id) => COURIER_NAMES[id]).join(', ') || 'none chosen yet'
            : 'Manual (list of Pakistani couriers, typed tracking)',
        )}
        {row('Online payments', file.payments ? 'Yes, JazzCash (set up by the owner)' : 'No')}
        {row(
          'Runs',
          {
            live: 'Live on Cloudflare',
            pg: 'Live with Postgres',
            practice: 'Practice, on this computer',
          }[file.where],
        )}
      </dl>
    </div>
  );
}

function Finished() {
  const { done } = wizard;
  const [, redraw] = useReducer((count) => count + 1, 0);
  const [copied, setCopied] = useState(false);
  const again = () => {
    wizard.done = null;
    wizard.f = null;
    wizard.step = 0;
    redraw();
  };
  if (done.waiting)
    return (
      <>
        <div className="head">
          <div>
            <h1>{`${done.name} is waiting for its contract`}</h1>
            <p className="lead">The store is set up as soon as everyone has signed the contract.</p>
          </div>
        </div>
        <div className="card" style={{ maxWidth: 640 }}>
          <p style={{ marginTop: 0 }}>
            {`We emailed the contract to ${done.emailed} ${done.emailed === 1 ? 'person' : 'people'}. Each opens the link in their email and signs. When the last signature arrives, the set-up starts by itself and the login details are emailed to you.`}
          </p>
          {done.problems?.length ? (
            <div className="notice warn">{`Not emailed: ${done.problems.join(' ')}`}</div>
          ) : null}
          <div className="row" style={{ marginTop: 16 }}>
            <Link className="btn p" to="/contracts">
              See who has signed
            </Link>
            <button type="button" className="btn g" onClick={again}>
              Add another store
            </button>
          </div>
        </div>
      </>
    );
  const lines = `Store:       ${done.name}\nLogin:       ${done.adminEmail}\nPassword:    ${done.password}\nValid until: ${fmtDay(done.validUntil)}${done.url ? `\nAdmin:       ${done.url}/admin` : ''}`;
  return (
    <>
      <div className="head">
        <div>
          <h1>{`${done.name} is ready`}</h1>
          <p className="lead">The store has its own database, admin account and subscription.</p>
        </div>
      </div>
      <div className="card" style={{ maxWidth: 640 }}>
        <div className="notice warn" style={{ marginBottom: 14 }}>
          The password is shown only now. Copy it and send it to the customer.
        </div>
        <div className="cred">{lines}</div>
        <div className="row" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="btn"
            onClick={async () => {
              await copyText(lines);
              setCopied(true);
            }}
          >
            {copied ? 'Copied ✓' : 'Copy login details'}
          </button>
          <Link className="btn p" to={`/store/${done.slug}`}>
            Manage this store
          </Link>
          <button type="button" className="btn g" onClick={again}>
            Add another store
          </button>
        </div>
      </div>
    </>
  );
}

export default function AddStore() {
  const [, redraw] = useReducer((count) => count + 1, 0);
  const rail = useRef(null);
  // on a phone the steps scroll sideways: bring the current one into view
  useEffect(() => {
    const on = rail.current?.querySelector('.on');
    if (on) rail.current.scrollLeft = Math.max(0, on.offsetLeft - 12);
  }, [wizard.step, wizard.done]);
  if (wizard.done) return <Finished />;
  if (!wizard.f) {
    wizard.f = freshForm();
    wizard.step = 0;
  }
  const file = wizard.f;
  const st = wizard.step;
  const needsContract = meta.me?.role !== 'owner'; // the owner's own stores need no contract
  const change = (patch) => {
    Object.assign(file, patch);
    redraw();
  };
  const go = (step) => {
    wizard.step = step;
    redraw();
    window.scrollTo(0, 0);
  };

  const next = async () => {
    if (st === 0 && (!file.name.trim() || !/\S+@\S+/.test(file.email)))
      return toast('Enter the store name and a valid admin email.', 'bad');
    if (st === 2 && file.couriers && !file.courierList.length)
      return toast(
        'Choose at least one courier, or turn courier booking off for the manual list.',
        'bad',
      );
    if (st === 3 && limitErr(file.limits)) return toast(limitErr(file.limits), 'bad');
    if (st === 3) {
      const bad = [
        ['maxBranches', 'branches', file.branches],
        ['maxWarehouses', 'warehouses', file.warehouses],
        ['maxCashiers', 'cashiers', file.pos],
      ].find(([key, , on]) => on && file[key] !== '' && !/^\d{1,7}$/.test(file[key]));
      if (bad) return toast(`The ${bad[1]} limit must be a whole number (0 for no limit).`, 'bad');
    }
    const neon =
      file.where === 'pg' &&
      meta.settings.neonKeySet &&
      meta.settings.neonProject &&
      file.pg.neon !== false;
    if (st === 4 && file.where === 'pg' && !neon && !(file.pg.url || '').trim())
      return toast('Paste the Postgres connection string.', 'bad');
    if (st < LAST) return go(st + 1);
    if (needsContract && !file.contract) return toast('Fill in the contract details first.', 'bad');
    if (
      !(await confirmBox(
        `Set up ${file.name.trim()}?`,
        file.where === 'practice'
          ? 'A practice store is created on this computer. Nothing goes online.'
          : `This creates the store's own database${file.publish ? ' and publishes the shop' : ''} on Cloudflare. It takes a minute or two.`,
        'Set it up',
      ))
    )
      return undefined;
    const body = {
      contract: needsContract ? file.contract : undefined,
      ...file.limits,
      branches: file.branches,
      maxBranches: file.maxBranches || '0',
      warehouses: file.warehouses,
      maxWarehouses: file.maxWarehouses || '0',
      pos: file.pos,
      maxCashiers: file.maxCashiers || '0',
      fbr: file.fbr,
      fbrMode: file.fbrMode,
      rx: file.rx,
      restaurant: file.restaurant,
      team: file.team,
      maxStaff: file.maxStaff || '0',
      slots: file.slots,
      appointments: file.appointments,
      inbox: file.inbox,
      whatsapp: file.whatsapp,
      couriers: file.couriers,
      courierList: file.courierList,
      payments: file.payments,
      taxMode: file.tax.mode,
      taxProvince: file.tax.mode === 'provincial' ? file.tax.province : undefined,
      name: file.name.trim(),
      adminEmail: file.email.trim(),
      adminName: file.adminName.trim(),
      months: file.months,
      preset: file.preset,
      plan: file.plan.trim(),
      live: file.where === 'live',
      driver: file.where === 'pg' ? 'pg' : 'd1',
      databaseUrl: file.where === 'pg' && neon ? '' : (file.pg.url || '').trim(),
      neon: file.where === 'pg' && !!neon,
      publish: file.where === 'practice' ? false : file.publish,
      ownAddress:
        file.where !== 'practice' &&
        file.publish &&
        file.own &&
        !!meta.settings.domain &&
        !!meta.settings.cfTokenSet,
      ...Object.fromEntries(
        Object.entries(file.support).map(([key, value]) => [`support_${key}`, value]),
      ),
    };
    try {
      const started = await api('POST', '/api/onboard', body);
      wizard.done = started.waiting ? started : await track(started.job);
      wizard.f = null;
      await loadCustomers();
      redraw();
    } catch (error) {
      await failBox(error);
    }
    return undefined;
  };

  return (
    <>
      <div className="head">
        <div>
          <h1>Add a store</h1>
          <p className="lead">
            A new customer gets their own database, admin account and subscription.
          </p>
        </div>
      </div>
      <div className="wiz">
        <div className="rail" ref={rail}>
          {STEPS.map((step, index) => (
            <a
              key={step}
              className={`${index === st ? 'on ' : ''}${index < st ? 'done' : ''}`}
              onClick={() => index <= st && go(index)}
            >
              <span className="n">{index < st ? '✓' : index + 1}</span>
              <span className="lbl">{step}</span>
            </a>
          ))}
        </div>
        <div>
          <div className="card">
            <h2 style={{ font: '600 1.3rem var(--serif)', marginBottom: 16 }}>{STEPS[st]}</h2>
            <Steps step={st} file={file} change={change} needsContract={needsContract} />
          </div>
          <div className="row" style={{ marginTop: 16 }}>
            {st > 0 ? (
              <button type="button" className="btn" onClick={() => go(st - 1)}>
                Back
              </button>
            ) : null}
            <span className="sp" />
            <button type="button" className="btn p" onClick={next}>
              {st === LAST ? 'Set up this store' : 'Continue'}
            </button>
          </div>
        </div>
        <Summary file={file} needsContract={needsContract} />
      </div>
    </>
  );
}
