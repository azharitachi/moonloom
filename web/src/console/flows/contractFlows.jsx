import React, { useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { formatPhone } from '../lib/format.js';
import { refresh } from '../state/store.js';
import Field from '../ui/Field.jsx';
import { RichEditor } from '../ui/Rich.jsx';
import Select from '../ui/Select.jsx';
import { SideHead, failBox } from '../ui/dialogs.jsx';
import { panel, toast } from '../ui/ui.js';

// Who brought the store in: a sales partner, an admin, or the company. Shown the same way everywhere.
export const BROUGHT = { partner: 'Sales partner', admin: 'Admin', company: 'The company' };
export function BroughtBy({ who }) {
  return (
    <div>
      {who.name ? <div>{who.name}</div> : null}
      <span className={`pill ${who.kind === 'company' ? '' : 'ok'}`}>{BROUGHT[who.kind]}</span>
    </div>
  );
}

const todayDay = () => new Date().toISOString().slice(0, 10);
const addDay = (day, days) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
export const moneyOf = (amount, currency) =>
  `${currency} ${Number(amount || 0).toLocaleString('en-US')}`;

// ---- the sidebar editor for contract wording: the standard wording, or the wording of one store ----
function EditorPanel({ heading, notice, value, saveLabel, save, close }) {
  const [title, setTitle] = useState(value.title);
  const text = useRef(null);
  return (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>{heading}</h2>
      </SideHead>
      <div className="notice warn">{notice}</div>
      <Field label="Title">
        <input
          value={title}
          maxLength={140}
          data-testid="contract-title"
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>
      <div className="small" style={{ fontWeight: 600, margin: '14px 0 6px' }}>
        Text
      </div>
      <RichEditor ref={text} value={value.text} />
      <p className="small muted">
        Use the &quot;Fill in for each store&quot; buttons to add the store name, your company, the
        sales partner and the date.
      </p>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close()}>
          Cancel
        </button>
        <button
          type="button"
          className="btn p"
          data-testid="contract-save"
          onClick={async () => {
            try {
              await save({ title, text: text.current.get() });
              close();
            } catch (error) {
              await failBox(error);
            }
          }}
        >
          {saveLabel}
        </button>
      </div>
    </>
  );
}
export const contractEditor = (options) =>
  panel((close) => <EditorPanel {...options} close={close} />, true);

export const editContractText = (template) =>
  contractEditor({
    heading: 'Edit the contract',
    notice:
      'This is the standard wording for contracts made from now on. Contracts already made keep the text they were made with, and a contract that has been signed can never be changed.',
    value: template,
    saveLabel: 'Save',
    save: async (value) => {
      await api('PUT', '/api/contracts/template', value);
      toast('Saved.');
      refresh();
    },
  });

// A contract with its own wording for ONE store. The standard wording and the other stores are not touched.
export const editStoreContract = (slug, name, value, replace = false, terms = undefined) =>
  contractEditor({
    heading: `Contract for ${name}`,
    notice: replace
      ? 'This wording is for this store only. The signatures on the current contract are kept in its history, and everyone must sign the new wording again. A contract that everyone has signed can never be changed.'
      : 'This wording is for this store only. Other stores keep the standard wording. Everyone who signs can open it once you save. A contract that everyone has signed can never be changed.',
    value,
    saveLabel: replace ? 'Save and ask for signatures again' : 'Make the contract',
    save: async (other) => {
      await api('POST', `/api/contracts/${slug}/create`, { replace, terms, ...other });
      toast('Contract made for this store.');
      refresh();
    },
  });

export async function makeContract(slug, replace = false, own = null, terms = undefined) {
  try {
    await api('POST', `/api/contracts/${slug}/create`, { replace, terms, ...(own || {}) });
    toast('Contract made. Signing emails were sent.');
    refresh();
  } catch (error) {
    await failBox(error);
  }
}

// ---- the details of one store's contract: owner, package, commission and timeline ----
// what a field accepts as it is typed: digits only, a number with up to 2 decimals, and never above its limit
const digitsUpTo = (max) => (text) => {
  const out = text.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return out && Number(out) > max ? String(max) : out;
};
const moneyUpTo = (max) => (text) => {
  const out = text
    .replace(/[^\d.]/g, '')
    .replace(/^(\d*\.?\d{0,2}).*$/, '$1')
    .replace(/^\./, '0.');
  return out && Number(out) > max ? String(max) : out;
};

// a worked example with real numbers, so the split is clear before anyone signs
function Example({ form, currency, introducer, sharing }) {
  // what the store pays us in a month: the monthly charge of the package (or a round example when none is set yet)
  const monthly = form.package.reduce((sum, item) => sum + (+item.rate || 0) * (+item.qty || 0), 0);
  const paid = monthly || 100000;
  const rate = +form.commission || 0;
  const cost = +form.cost || 0;
  const share = sharing ? +form.share || 0 : 0;
  const commission = Math.round((paid * rate) / 100);
  const left = Math.max(0, commission - cost);
  const theirs = Math.round((left * share) / 100);
  const line = (text, amount, bold) => {
    const Tag = bold ? 'b' : 'span';
    return (
      <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
        <Tag>{text}</Tag>
        <Tag>{amount}</Tag>
      </div>
    );
  };
  return (
    <div className="notice" data-testid="cd-split">
      <div className="small muted" style={{ marginBottom: 6 }}>
        {`Example: the store pays us ${moneyOf(paid, currency)} in a month`}
      </div>
      {line(`Commission (${rate}%)`, moneyOf(commission, currency))}
      {line('Company cost, taken off first', `− ${moneyOf(Math.min(cost, commission), currency)}`)}
      {line('Left to share', moneyOf(left, currency), true)}
      {sharing ? line(`${introducer.name} (${share}%)`, moneyOf(theirs, currency)) : null}
      {line('The company keeps', moneyOf(left - theirs, currency), true)}
      {cost > commission ? (
        <div className="small muted" style={{ marginTop: 6 }}>
          {`At this payment the commission does not cover the cost, so nobody is paid and the company bears ${moneyOf(cost - commission, currency)}.`}
        </div>
      ) : null}
    </div>
  );
}

function Total({ form, currency }) {
  const monthly = form.package.reduce((sum, item) => sum + (+item.rate || 0) * (+item.qty || 0), 0);
  const days = Math.max(0, Math.floor(+form.trialDays || 0));
  const trialEnds = days && form.startDate ? addDay(form.startDate, days) : '';
  const sums = form.package
    .filter((item) => item.label && +item.rate)
    .map(
      (item) =>
        `${item.label}: ${(+item.qty || 0) > 1 ? `${item.qty} × ${moneyOf(item.rate, currency)} = ` : ''}${moneyOf((+item.rate || 0) * (+item.qty || 0), currency)}`,
    );
  return (
    <div className="notice" data-testid="cd-summary">
      <b data-testid="cd-monthly">{`${moneyOf(monthly, currency)} per month`}</b>
      {sums.length ? (
        <div className="small" data-testid="cd-breakdown">
          {sums.join(' + ')}
        </div>
      ) : null}
      <div className="small">
        {`${form.commission ? `Plus ${form.commission}% of the store's sales. ` : ''}${
          trialEnds
            ? `Trial until ${trialEnds}; charged from then.`
            : 'No trial: charged from the start date.'
        } ${form.endDate ? `Ends on ${form.endDate}.` : 'No end date.'}`}
      </div>
    </div>
  );
}

function DetailsPanel({ name, template, introducer, saveLabel, close }) {
  const currency = template.currency || 'Rs.';
  const limit = template.limits; // how much each field may hold: the server's numbers
  const [form, setForm] = useState({
    ownerName: '',
    ownerPhone: '',
    ownerId: '',
    ownerAddress: '',
    commission: '',
    cost: '',
    share: '',
    package: [{ label: 'Monthly store package', rate: '', qty: 1 }],
    startDate: todayDay(),
    trialDays: '',
    endDate: '',
  });
  const sharing = introducer.kind !== 'company';
  const set = (patch) => setForm((was) => ({ ...was, ...patch }));
  // `fix` rewrites what was typed (a phone number gets its spaces, a quantity loses its letters)
  const field = (label, key, attrs = {}, fix = null, hint = '') => (
    <Field label={label}>
      <input
        {...attrs}
        value={form[key]}
        data-testid={`cd-${key}`}
        onChange={(event) => set({ [key]: fix ? fix(event.target.value) : event.target.value })}
      />
      {hint ? <small>{hint}</small> : null}
    </Field>
  );
  const edit = (index, patch) =>
    set({ package: form.package.map((item, at) => (at === index ? { ...item, ...patch } : item)) });
  return (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>{`Contract details for ${name}`}</h2>
      </SideHead>
      <div className="notice">
        These details are written into the contract for this store. Everyone signs the same figures.
      </div>
      <h3>Store owner</h3>
      {field('Name', 'ownerName', { maxLength: limit.ownerName.max, placeholder: 'e.g. Ali Raza' })}
      {field(
        'Phone',
        'ownerPhone',
        {
          type: 'tel',
          inputMode: 'tel',
          maxLength: limit.ownerPhone.max,
          placeholder: '0300 1234567',
        },
        (text) => formatPhone(text),
      )}
      {field(
        'CNIC or NTN',
        'ownerId',
        {
          inputMode: 'numeric',
          maxLength: limit.ownerId.max,
          placeholder: '35201-1234567-1 or 1234567',
        },
        (text) => text.replace(/[^\d-]/g, ''),
        'CNIC: 13 digits. NTN: 7 digits.',
      )}
      {field('Address', 'ownerAddress', { maxLength: limit.ownerAddress.max })}
      <h3>What the store pays</h3>
      <p className="small muted">
        List what this store pays each month. The monthly charge is the rate times the quantity of
        each item, added up. The contract shows each item and the total, so everyone can see how it
        was reached.
      </p>
      <div>
        {form.package.map((item, index) => (
          <div
            className="row"
            style={{ alignItems: 'flex-end', gap: 8, marginBottom: 8 }}
            key={index}
          >
            <label style={{ flex: 2 }}>
              {index ? '' : 'Item'}
              <input
                value={item.label}
                maxLength={limit.itemLabel.max}
                aria-label={`Package item ${index + 1}`}
                data-testid={`cd-item-${index}`}
                onChange={(event) => edit(index, { label: event.target.value })}
              />
            </label>
            <label style={{ flex: 1 }}>
              {index ? '' : `Rate (${currency})`}
              <input
                value={item.rate}
                inputMode="decimal"
                maxLength={11}
                aria-label={`Rate of item ${index + 1}`}
                data-testid={`cd-rate-${index}`}
                onChange={(event) =>
                  edit(index, { rate: moneyUpTo(limit.rate.max)(event.target.value) })
                }
              />
            </label>
            <label style={{ flex: '0 0 72px' }}>
              {index ? '' : 'Qty'}
              <input
                value={item.qty}
                inputMode="numeric"
                maxLength={String(limit.qty.max).length}
                aria-label={`Quantity of item ${index + 1}`}
                data-testid={`cd-qty-${index}`}
                onChange={(event) =>
                  edit(index, { qty: digitsUpTo(limit.qty.max)(event.target.value) })
                }
              />
            </label>
            <button
              type="button"
              className="btn s"
              aria-label={`Remove item ${index + 1}`}
              onClick={() => set({ package: form.package.filter((_, at) => at !== index) })}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="btn s"
        data-testid="cd-add-item"
        onClick={() => {
          if (form.package.length >= limit.items)
            toast(`A package can have ${limit.items} items at most.`, 'bad');
          else set({ package: [...form.package, { label: '', rate: '', qty: 1 }] });
        }}
      >
        Add an item
      </button>
      <h3>Commission</h3>
      {field(
        'Commission on sales (%)',
        'commission',
        { inputMode: 'decimal', maxLength: 6, placeholder: 'e.g. 3' },
        moneyUpTo(limit.commission.max),
        `Between 0 and ${limit.commission.max}. The store pays this on top of the monthly charge.`,
      )}
      {field(
        `Company cost per month (${currency})`,
        'cost',
        { inputMode: 'decimal', maxLength: 11, placeholder: 'e.g. 500' },
        moneyUpTo(limit.cost.max),
        'What it costs the company to run this store (hosting, support). It comes off the commission before anyone is paid. It is not written in the contract.',
      )}
      {sharing ? (
        <div>
          <div className="notice" style={{ marginBottom: 10 }}>
            {`${introducer.name} brought this store in (${introducer.kind === 'partner' ? 'sales partner' : 'admin'}), so they get a share of what is left of the commission.`}
          </div>
          {field(
            `Share for ${introducer.name} (%)`,
            'share',
            { inputMode: 'decimal', maxLength: 6, placeholder: 'e.g. 40' },
            moneyUpTo(limit.share.max),
            `Between 0 and ${limit.share.max}. Of what is left after the company cost. The company keeps the rest.`,
          )}
        </div>
      ) : (
        <div className="notice">
          The company brought this store in, so the company keeps all of the commission after its
          cost.
        </div>
      )}
      <Example form={form} currency={currency} introducer={introducer} sharing={sharing} />
      <Total form={form} currency={currency} />
      <h3>Timeline</h3>
      {field('Starts on', 'startDate', {
        type: 'date',
        min: addDay(todayDay(), -Math.round(limit.startYearsBack * 365.25)),
        max: addDay(todayDay(), Math.round(limit.startYearsAhead * 365.25)),
      })}
      {field(
        'Trial (days)',
        'trialDays',
        {
          inputMode: 'numeric',
          maxLength: String(limit.trialDays.max).length,
          placeholder: 'Leave empty for no trial',
        },
        digitsUpTo(limit.trialDays.max),
        `Up to ${limit.trialDays.max} days.`,
      )}
      {field('Ends on (optional)', 'endDate', {
        type: 'date',
        min: form.startDate,
        max: addDay(todayDay(), Math.round((limit.startYearsAhead + limit.contractYears) * 365.25)),
      })}
      <p className="small muted">
        Leave the end date empty when the contract runs until someone ends it.
      </p>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close()}>
          Cancel
        </button>
        <button
          type="button"
          className="btn p"
          data-testid="cd-save"
          onClick={async () => {
            const typed = {
              ...form,
              package: form.package.filter((item) => item.label || item.rate),
            };
            try {
              await api('POST', '/api/contracts/check-terms', typed); // the panel stays open while something is wrong
            } catch (error) {
              await failBox(error);
              return;
            }
            close(typed);
          }}
        >
          {saveLabel}
        </button>
      </div>
    </>
  );
}

// The form (a side panel) a new contract is made from. `onDone(terms)` gets what was typed; the server checks it.
export async function contractDetails({
  name,
  onDone,
  saveLabel = 'Continue',
  introducer = { kind: 'company', name: '' },
}) {
  const { template } = await api('GET', '/api/contracts');
  const typed = await panel(
    (close) => (
      <DetailsPanel
        name={name}
        template={template}
        introducer={introducer}
        saveLabel={saveLabel}
        close={close}
      />
    ),
    false,
  );
  if (typed) await onDone(typed);
}
// A contract that already has its details (a replacement) keeps them: `then` runs at once with no new details.
export function askDetails(slug, name, existing, then, introducer) {
  if (existing) return then(undefined);
  return contractDetails({ name, onDone: then, introducer });
}

// ---- handing a store over to another sales partner ----
function HandoverPanel({ name, current, options, slug, close }) {
  const [to, setTo] = useState(options[0].value);
  const [note, setNote] = useState('');
  return (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>{`Hand over ${name}`}</h2>
      </SideHead>
      <div className="notice warn">
        {`${name} is with ${current} now. It moves to the sales partner you choose only when every admin, ${current} and the new sales partner have all agreed. If ${current} has left, you attach their email reply instead. The contract itself does not change.`}
      </div>
      <Field label="New sales partner">
        <Select value={to} options={options} onChange={setTo} label="New sales partner" block />
      </Field>
      <Field label="Note">
        <textarea
          rows={3}
          maxLength={1000}
          placeholder="Why the store is changing hands (optional)"
          aria-label="Note"
          data-testid="handover-note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close()}>
          Cancel
        </button>
        <button
          type="button"
          className="btn p"
          data-testid="handover-start"
          onClick={async () => {
            try {
              await api('POST', `/api/contracts/${slug}/handover`, { to, note });
              close();
              toast('Handover started. Signing emails were sent.');
              refresh();
            } catch (error) {
              await failBox(error);
            }
          }}
        >
          Start the handover
        </button>
      </div>
    </>
  );
}
// the form to start a handover: who takes the store over, and why
export async function startHandover(slug, name, current) {
  const team = await api('GET', '/api/team');
  const options = team.members
    .filter((member) => member.role === 'manager' && member.email !== current)
    .map((member) => ({ value: member.email, label: member.email }));
  if (!options.length) {
    await failBox(
      new Error(
        'There is no other sales partner to hand this store to. Add one under People first.',
      ),
    );
    return;
  }
  await panel((close) => (
    <HandoverPanel name={name} current={current} options={options} slug={slug} close={close} />
  ));
}

function ProofPanel({ slug, name, from, close }) {
  const [text, setText] = useState('');
  const [day, setDay] = useState('');
  const [fileName, setFileName] = useState('');
  return (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>{`Proof from ${from}`}</h2>
      </SideHead>
      <div className="notice warn">
        {`${from} is no longer in the system, so they cannot sign. Attach the email in which they agree to hand over ${name}. The Console keeps the text exactly as you give it, with your name and the time. It cannot check that the email is genuine: keep the original email as well.`}
      </div>
      <Field label="The email">
        <textarea
          rows={10}
          placeholder="Paste the whole email: who sent it, the date, and what it says"
          aria-label="The email"
          data-testid="proof-text"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <div className="small" style={{ margin: '6px 0' }}>
        Or load an .eml or .txt file:
      </div>
      <input
        type="file"
        accept=".eml,.txt,text/plain"
        aria-label="Load an email file"
        onChange={async (event) => {
          const file = event.target.files[0];
          if (!file) return;
          if (file.size > 300000) {
            await failBox(new Error('That file is too big for an email (300 KB at most).'));
            return;
          }
          setText(await file.text());
          setFileName(file.name);
        }}
      />
      <Field label="Date of the email">
        <input
          type="date"
          aria-label="Date of the email"
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      </Field>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button type="button" className="btn" onClick={() => close()}>
          Cancel
        </button>
        <button
          type="button"
          className="btn p"
          data-testid="proof-save"
          onClick={async () => {
            try {
              await api('POST', `/api/contracts/${slug}/handover-proof`, {
                text,
                receivedOn: day,
                fileName,
              });
              close();
              toast('Email attached.');
              refresh();
            } catch (error) {
              await failBox(error);
            }
          }}
        >
          Attach the email
        </button>
      </div>
    </>
  );
}
// The sales partner who gives the store up has left: the email in which they agree is attached as proof.
export const attachProof = (slug, name, from) =>
  panel((close) => <ProofPanel slug={slug} name={name} from={from} close={close} />);
