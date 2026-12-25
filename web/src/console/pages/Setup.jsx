import React, { useState } from 'react';
import { api } from '../lib/api.js';
import { formatPhone } from '../lib/format.js';
import { doJob } from '../lib/jobs.js';
import { pending, usePage } from '../lib/usePage.jsx';
import { emit, meta, refresh, useStore } from '../state/store.js';
import Field from '../ui/Field.jsx';
import { failBox } from '../ui/dialogs.jsx';
import { toast } from '../ui/ui.js';
import { TEMPLATES } from '../../../../api/shared/services/whatsapp/templates.js';

// Runs a save: shows the failure in the app's own box, and returns whether it worked.
const attempt = async (work) => {
  try {
    await work();
    return true;
  } catch (error) {
    await failBox(error);
    return false;
  }
};
const input = (state, set, key, attrs = {}) => (
  <input
    {...attrs}
    value={state[key]}
    onChange={(event) => set({ ...state, [key]: event.target.value })}
  />
);

function Checks({ checks }) {
  const allOk = checks.every((check) => check.ok);
  return (
    <div className="card">
      <h2>{allOk ? 'Everything is ready' : 'Before you start'}</h2>
      {checks.map((check) => (
        <div className="check" key={check.id || check.label}>
          <span className={`ic ${check.ok ? 'y' : 'n'}`}>{check.ok ? '✓' : '!'}</span>
          <div>
            <b>{check.label}</b>
            {check.detail ? <div className="small muted">{check.detail}</div> : null}
            {check.ok ? null : (
              <div className="small" style={{ color: 'var(--bad)' }}>
                {check.fix}
              </div>
            )}
          </div>
        </div>
      ))}
      {checks.find((check) => check.id === 'cloudflare')?.ok ? null : (
        <div style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn p"
            onClick={async () => {
              if (await attempt(() => doJob('POST', '/api/setup/connect')))
                toast('Cloudflare connected');
              refresh();
            }}
          >
            Connect Cloudflare
          </button>
        </div>
      )}
    </div>
  );
}

const saveSettings = async (body) => {
  const data = await api('PUT', '/api/settings', body);
  meta.settings = data.settings;
  emit();
};

function DomainCard() {
  const st = meta.settings;
  const [vals, setVals] = useState({
    domain: st.domain || '',
    token: '',
    account: st.cfAccount || '',
  });
  return (
    <div className="card">
      <h2>Your domain</h2>
      <p className="muted small" style={{ marginTop: -4 }}>
        Each live store can get its own address (storename.yourdomain.com) with Turnstile human
        verification switched on. The domain must already be in your Cloudflare account.
      </p>
      <div className="form">
        <Field label="Domain you own">
          {input(vals, setVals, 'domain', {
            placeholder: 'keeptab.app',
            autoComplete: 'off',
            spellCheck: false,
          })}
        </Field>
        <Field label="Cloudflare access token">
          {input(vals, setVals, 'token', {
            type: 'password',
            autoComplete: 'off',
            placeholder: st.cfTokenSet
              ? 'Saved. Leave empty to keep it.'
              : 'Paste the access token',
          })}
          <small>
            Cloudflare → My Profile → API Tokens → Create Token (custom). Permissions: Account ·
            Turnstile · Edit, and Zone · Zone · Read. Kept only on this computer.
          </small>
        </Field>
        <Field label="Cloudflare account ID">
          {input(vals, setVals, 'account', {
            placeholder: '32 letters and numbers (optional)',
            autoComplete: 'off',
            spellCheck: false,
          })}
          <small>
            Only needed if your token can see more than one Cloudflare account, or database creation
            says it cannot tell which account. Find it in Cloudflare: open any domain, the Account
            ID is on the right of the Overview page.
          </small>
        </Field>
        <div className="row">
          <button
            type="button"
            className="btn"
            onClick={async () => {
              if (
                await attempt(() =>
                  api('POST', '/api/settings/check-domain', {
                    domain: vals.domain,
                    cfToken: vals.token,
                  }),
                )
              )
                toast('Domain and token work');
            }}
          >
            Check
          </button>
          <button
            type="button"
            className="btn p"
            onClick={async () => {
              if (
                await attempt(() =>
                  saveSettings({
                    domain: vals.domain,
                    cfToken: vals.token,
                    cfAccount: vals.account,
                  }),
                )
              ) {
                setVals({ ...vals, token: '' });
                toast('Domain saved');
              }
            }}
          >
            Save
          </button>
          {st.cfTokenSet ? (
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await saveSettings({ clearCfToken: true });
                toast('Token removed');
              }}
            >
              Remove token
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function NeonCard() {
  const st = meta.settings;
  const [vals, setVals] = useState({ project: st.neonProject || '', key: '' });
  return (
    <div className="card">
      <h2>Your Postgres on Neon</h2>
      <p className="muted small" style={{ marginTop: -4 }}>
        Optional. With these saved, a store that should use Postgres gets its own database created
        for it automatically, with the tables set up. All stores share one Neon project, each with
        its own database.
      </p>
      <div className="form">
        <Field label="Neon project name">
          {input(vals, setVals, 'project', { placeholder: 'Moonloom stores', autoComplete: 'off' })}
          <small>Created the first time it is needed, or reused if it already exists.</small>
        </Field>
        <Field label="Neon API key">
          {input(vals, setVals, 'key', {
            type: 'password',
            autoComplete: 'off',
            placeholder: st.neonKeySet
              ? 'Saved. Leave empty to keep it.'
              : 'Paste the Neon API key',
          })}
          <small>Neon console → Account settings → API keys. Kept only on this computer.</small>
        </Field>
        <div className="row">
          <button
            type="button"
            className="btn"
            onClick={async () => {
              if (
                await attempt(() =>
                  api('POST', '/api/settings/check-neon', {
                    neonKey: vals.key,
                    neonProject: vals.project,
                  }),
                )
              )
                toast('Neon key works');
            }}
          >
            Check
          </button>
          <button
            type="button"
            className="btn p"
            onClick={async () => {
              if (
                await attempt(() => saveSettings({ neonProject: vals.project, neonKey: vals.key }))
              ) {
                setVals({ ...vals, key: '' });
                toast('Neon settings saved');
              }
            }}
          >
            Save
          </button>
          {st.neonKeySet ? (
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await saveSettings({ clearNeonKey: true });
                toast('Key removed');
              }}
            >
              Remove key
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function BillingCard() {
  const st = meta.settings;
  const [vals, setVals] = useState({
    business: st.bill_business || '',
    email: st.bill_email || '',
    address: st.bill_address || '',
    payment: st.bill_payment || '',
    currency: st.bill_currency || 'Rs.',
    prefix: st.bill_prefix || 'INV-',
    note: st.bill_note || '',
    key: '',
  });
  const values = () => ({
    bill_business: vals.business,
    bill_email: vals.email,
    bill_address: vals.address,
    bill_payment: vals.payment,
    bill_currency: vals.currency,
    bill_prefix: vals.prefix,
    bill_note: vals.note,
    resendKey: vals.key,
  });
  const area = (key, rows) => (
    <textarea
      rows={rows}
      value={vals[key]}
      onChange={(event) => setVals({ ...vals, [key]: event.target.value })}
    />
  );
  return (
    <div className="card">
      <h2>Billing and emails</h2>
      <p className="muted small" style={{ marginTop: -4 }}>
        Shown on the invoices and receipts you send to customers. Emails go out through your own
        Resend account (resend.com), from the address below.
      </p>
      <div className="form">
        <Field label="Business name">
          {input(vals, setVals, 'business', { autoComplete: 'off' })}
        </Field>
        <Field label="Billing email (from)">
          {input(vals, setVals, 'email', { type: 'email', autoComplete: 'off' })}
        </Field>
        <Field label="Business address">{area('address', 2)}</Field>
        <Field label="How customers pay you">
          {area('payment', 3)}
          <small>
            Bank name, account title and number, JazzCash or Easypaisa number. Printed on every
            invoice.
          </small>
        </Field>
        <Field label="Currency">{input(vals, setVals, 'currency')}</Field>
        <Field label="Invoice number starts with">{input(vals, setVals, 'prefix')}</Field>
        <Field label="Footer note (optional)">{input(vals, setVals, 'note')}</Field>
        <Field label="Resend API key">
          {input(vals, setVals, 'key', {
            type: 'password',
            autoComplete: 'off',
            placeholder: st.resendKeySet
              ? 'Saved. Leave empty to keep it.'
              : 'Paste the Resend API key',
          })}
          <small>
            resend.com → API Keys. The billing email must be on a domain verified in Resend. Kept
            only on this computer.
          </small>
        </Field>
        <div className="row">
          <button
            type="button"
            className="btn"
            onClick={async () => {
              if (
                await attempt(async () => {
                  await api('PUT', '/api/settings', values());
                  await api('POST', '/api/billing/test-email', {});
                })
              )
                toast(`Test email sent to ${vals.email || 'your billing email'}`);
            }}
          >
            Save and send test email
          </button>
          <button
            type="button"
            className="btn p"
            onClick={async () => {
              if (await attempt(() => saveSettings(values()))) {
                setVals({ ...vals, key: '' });
                toast('Billing details saved');
              }
            }}
          >
            Save
          </button>
          {st.resendKeySet ? (
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await saveSettings({ clearResendKey: true });
                toast('Key removed');
              }}
            >
              Remove key
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function WhatsappCard() {
  const st = meta.settings;
  const [price, setPrice] = useState(st.wa_credit_price || '');
  const [secret, setSecret] = useState('');
  const [word, setWord] = useState(st.wa_verify_token || '');
  const relay = meta.waRelay || {};
  const stats = relay.stats;
  const currency = st.bill_currency || 'Rs.';
  return (
    <div className="card" data-testid="wa-setup">
      <h2>WhatsApp messages</h2>
      <p className="muted small" style={{ marginTop: -4 }}>
        Stores can message shoppers on WhatsApp about their orders. You send the messages from your
        own WhatsApp Business number; each store pays you for what it uses through credits.
      </p>
      <div className="notice">
        <b>What a credit is.</b> One credit is one WhatsApp message sent to a shopper. A store buys
        credits from you, each message takes one, and credits never run out at the end of a month:
        what is left carries over. If a message cannot be delivered, its credit is given back. A
        store with no credits left simply stops sending (its emails still go out).
      </div>
      <div className="form">
        <Field label={`Price of one credit (${currency})`}>
          <input
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            placeholder="6"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
          <small>
            Set it above what Meta charges you per message, so you keep a margin. It is used to work
            out the credits when you record a store's payment. Meta's price list for Pakistan is in
            the WhatsApp Business Platform pricing page.
          </small>
        </Field>
        <div>
          <button
            type="button"
            className="btn p"
            onClick={async () => {
              if (await attempt(() => saveSettings({ wa_credit_price: price })))
                toast('Price saved');
            }}
          >
            Save price
          </button>
        </div>
      </div>
      <h3 style={{ margin: '14px 0 4px' }}>Delivery reports</h3>
      <p className="muted small" style={{ marginTop: 0 }}>
        All stores send from your one number, and Meta allows one webhook address. So Meta reports
        to the Console, and the Console passes each report on to the store that sent the message
        (delivered, read, or failed, which gives the credit back).
      </p>
      <div className="form" data-testid="wa-relay">
        <Field label="Webhook address to give Meta">
          <input
            readOnly
            value={relay.url || ''}
            placeholder="Needs the online Console"
            onFocus={(event) => event.target.select()}
          />
          {relay.url ? null : (
            <small>
              Meta must be able to reach this address. Use the online Console, or set
              CONSOLE_PUBLIC_URL to the address people can reach.
            </small>
          )}
        </Field>
        <Field label="App secret">
          <input
            type="password"
            autoComplete="off"
            value={secret}
            placeholder={
              st.waAppSecretSet ? 'Saved. Leave empty to keep it.' : 'Paste the app secret'
            }
            onChange={(event) => setSecret(event.target.value)}
          />
          <small>
            Meta developer app → Settings → Basic. Used to check a report is really from Meta.
          </small>
        </Field>
        <Field label="Check word">
          <input
            value={word}
            autoComplete="off"
            spellCheck={false}
            placeholder="Any long word you make up"
            onChange={(event) => setWord(event.target.value)}
          />
          <small>Type the same word in Meta when you save the webhook address.</small>
        </Field>
        <div className="row">
          <button
            type="button"
            className="btn p"
            onClick={async () => {
              if (
                await attempt(() => saveSettings({ waAppSecret: secret, wa_verify_token: word }))
              ) {
                setSecret('');
                toast('Delivery report settings saved');
              }
            }}
          >
            Save
          </button>
        </div>
        <div className="small muted" data-testid="wa-relay-stats">
          {stats
            ? `Last report ${new Date(stats.at).toLocaleString()} · ${stats.passed} passed on to stores${
                stats.failed
                  ? ` · ${stats.failed} could not be delivered${stats.lastError ? ` (${stats.lastError})` : ''}`
                  : ''
              }`
            : 'No report received yet.'}
        </div>
      </div>
      <h3 style={{ margin: '14px 0 4px' }}>Set it up with Meta (once)</h3>
      <ol className="small" style={{ margin: '0 0 8px 18px', lineHeight: 1.6 }}>
        <li>Create a Meta Business account and complete business verification.</li>
        <li>Create a Meta developer app, add WhatsApp, and register the number that will send.</li>
        <li>
          Add a payment method to the WhatsApp Business account: Meta bills you for every message.
        </li>
        <li>
          Create the message templates below (category Utility, same names, same wording) and wait
          for approval.
        </li>
        <li>
          Save the app secret and a check word below, then in Meta set the webhook address to the
          Console address shown there and subscribe to messages.
        </li>
        <li>
          On each store that uses it, open Environment and fill the WhatsApp settings: access token,
          phone number ID and app secret (the same on every store).
        </li>
        <li>Turn WhatsApp on for the store and add its first credits.</li>
      </ol>
      <h3 style={{ margin: '10px 0 4px' }}>Message templates</h3>
      <div className="small muted" style={{ marginBottom: 6 }}>
        Create these in Meta. The numbered gaps are filled in by the shop.
      </div>
      {Object.entries(TEMPLATES).map(([key, item]) => (
        <div key={key} className="small" style={{ marginBottom: 8 }}>
          <b>{key}</b> <span className="muted">({item.label})</span>
          <div
            style={{
              background: 'var(--soft, #f3f3f6)',
              padding: '6px 8px',
              borderRadius: 6,
              userSelect: 'all',
            }}
          >
            {item.body}
          </div>
          <div className="muted">
            {item.gaps.map((gap, index) => `{{${index + 1}}} ${gap}`).join(' · ')}
            {item.button ? ` · Button: "${item.button}" (quick reply, one button)` : ''}
          </div>
        </div>
      ))}
      <p className="small muted" style={{ marginBottom: 0 }}>
        Shared number: all stores send from the same number, so one store's spam can limit the
        number for everyone. Watch the number's quality rating in Meta.
      </p>
    </div>
  );
}

function DefaultsCard() {
  const st = meta.settings;
  const [vals, setVals] = useState({
    name: st.support_name || '',
    email: st.support_email || '',
    phone: formatPhone(st.support_phone || ''),
    whatsapp: formatPhone(st.support_whatsapp || '', { international: true }),
    hours: st.support_hours || '',
    tz: st.tz || '+05:00',
  });
  const phone = (key, international, placeholder) => (
    <input
      type="tel"
      inputMode="tel"
      maxLength={20}
      placeholder={placeholder}
      value={vals[key]}
      onChange={(event) =>
        setVals({ ...vals, [key]: formatPhone(event.target.value, { international }) })
      }
    />
  );
  return (
    <div className="card">
      <h2>Your defaults</h2>
      <p className="muted small" style={{ marginTop: -4 }}>
        Used for every new store. The support contact is what a customer sees when their
        subscription has ended.
      </p>
      <div className="form">
        <div className="two">
          <Field label="Support name">{input(vals, setVals, 'name')}</Field>
          <Field label="Support email">{input(vals, setVals, 'email')}</Field>
        </div>
        <div className="two">
          <Field label="Support phone">{phone('phone', false)}</Field>
          <Field label="Support WhatsApp">{phone('whatsapp', true)}</Field>
        </div>
        <Field label="Support hours">{input(vals, setVals, 'hours')}</Field>
        <Field label="Time zone for dates">
          {input(vals, setVals, 'tz')}
          <small>
            Pakistan is +05:00. A subscription &quot;until 31 Jan&quot; ends at the very end of that
            day in this time zone.
          </small>
        </Field>
        <div>
          <button
            type="button"
            className="btn p"
            onClick={async () => {
              if (
                await attempt(() =>
                  saveSettings({
                    support_name: vals.name,
                    support_email: vals.email,
                    support_phone: vals.phone,
                    support_whatsapp: vals.whatsapp,
                    support_hours: vals.hours,
                    tz: vals.tz,
                  }),
                )
              )
                toast('Defaults saved');
            }}
          >
            Save defaults
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Setup() {
  const state = usePage(() => api('GET', '/api/setup'));
  useStore(); // settings changes (a key saved or removed) redraw the cards
  const wait = pending(state);
  if (wait) return wait;
  return (
    <>
      <div className="head">
        <div>
          <h1>Setup</h1>
          <p className="lead">Check that this computer is ready and set your defaults.</p>
        </div>
      </div>
      <div className="masonry">
        <Checks checks={state.data.checks} />
        <DomainCard />
        <NeonCard />
        <BillingCard />
        <WhatsappCard />
        <DefaultsCard />
      </div>
    </>
  );
}
