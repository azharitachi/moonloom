// Form pieces shared by "Add a store" and the change panels on a store: limits, couriers and payments, sales tax.
import React from 'react';
import { meta } from '../state/store.js';
import Field, { Radio } from '../ui/Field.jsx';
import Select from '../ui/Select.jsx';

// The plan: how many products, categories and promotions a store may have. Required when a store is set up; 0 = unlimited.
export const PLANS = [
  ['Starter', 50, 10, 5, 5000],
  ['Growth', 500, 50, 20, 50000],
  ['Unlimited', 0, 0, 0, 0],
];
export const LIMIT_FIELDS = [
  ['maxProducts', 'Products', 'e.g. 100'],
  ['maxCategories', 'Categories', 'e.g. 20'],
  ['maxPromotions', 'Promotions', 'e.g. 10'],
  ['maxVariants', 'Variants per product', 'e.g. 25 (blank: the usual 100)'],
  ['maxRequestsPerDay', 'Shopper requests per day', 'e.g. 20000'],
];
const LIMIT_KEYS = LIMIT_FIELDS.map(([key]) => key);

export function LimitsBox({ value, onChange }) {
  const quick = (plan) => {
    const next = { ...value };
    LIMIT_KEYS.forEach((key, index) => {
      next[key] = String(plan[index]);
    });
    onChange(next);
  };
  return (
    <div className="form">
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span className="small muted">Quick fill</span>
        {PLANS.map(([name, ...plan]) => (
          <button type="button" className="btn" key={name} onClick={() => quick(plan)}>
            {name}
          </button>
        ))}
      </div>
      <div className="two">
        {LIMIT_FIELDS.map(([key, label, placeholder]) => (
          <Field key={key} label={label}>
            <input
              type="text"
              inputMode="numeric"
              placeholder={placeholder}
              data-testid={`limit-${key}`}
              value={value[key] === '' || value[key] == null ? '' : String(value[key])}
              onChange={(event) => onChange({ ...value, [key]: event.target.value.trim() })}
            />
          </Field>
        ))}
      </div>
      <small className="muted">
        Enter 0 for unlimited. The store cannot add more than this, in the admin, through its API,
        or with an Excel import. Requests per day caps shopper traffic (page views, search, cart,
        checkout); the owner and staff screens, sign-in and payment callbacks are never blocked, and
        the count restarts each day at midnight Pakistan time. Only you can change these, from here.
      </small>
    </div>
  );
}

export const limitErr = (line) => {
  for (const [key, label] of [
    ['maxProducts', 'products'],
    ['maxCategories', 'categories'],
    ['maxPromotions', 'promotions'],
  ]) {
    const content = String(line[key] ?? '').trim();
    if (content === '') return `Set the ${label} limit (0 for unlimited).`;
    if (!/^\d{1,7}$/.test(content))
      return `The ${label} limit must be a whole number (0 for unlimited).`;
  }
  const variants = String(line.maxVariants ?? '').trim();
  if (variants !== '' && !/^\d{1,7}$/.test(variants))
    return 'Variants per product must be a whole number (0 for the usual maximum).';
  const text = String(line.maxRequestsPerDay ?? '').trim();
  if (text !== '' && !/^\d{1,9}$/.test(text))
    return 'Requests per day must be a whole number (0 for unlimited).';
  return '';
};

export const taxRateOf = (tax) => {
  if (tax.mode === 'federal') return meta.tax.federal.rate;
  if (tax.mode === 'provincial')
    return meta.tax.provinces.find((province) => province.id === tax.province)?.rate ?? 0;
  return 0;
};
export const limitWord = (number) => (number ? String(number) : 'Unlimited');
export const COURIER_NAMES = { postex: 'PostEx', tcs: 'TCS', leopards: 'Leopards' };

// Courier booking on/off + which couriers, and JazzCash on/off. `value` is {couriers, courierList, payments}.
export function IntegrationsBox({ value, onChange }) {
  return (
    <div>
      <label className="opt">
        <input
          type="checkbox"
          checked={!!value.couriers}
          onChange={(event) => onChange({ ...value, couriers: event.target.checked })}
        />
        <span>
          <b>Book parcels through a courier company</b>
          <span className="muted">
            On: the owner and branch managers get the Couriers module, and orders can be booked with
            the couriers you tick below. Off: manual. Staff pick a courier from the list of
            Pakistani couriers, type the tracking id and move the status themselves.
          </span>
        </span>
      </label>
      {value.couriers ? (
        <div className="choice" style={{ margin: '6px 0 10px 28px' }}>
          {Object.entries(COURIER_NAMES).map(([id, name]) => (
            <label className="opt" key={id}>
              <input
                type="checkbox"
                checked={value.courierList.includes(id)}
                onChange={(event) =>
                  onChange({
                    ...value,
                    courierList: event.target.checked
                      ? [...value.courierList, id]
                      : value.courierList.filter((courier) => courier !== id),
                  })
                }
              />
              <span>
                <b>{name}</b>
              </span>
            </label>
          ))}
        </div>
      ) : null}
      <label className="opt">
        <input
          type="checkbox"
          checked={!!value.payments}
          onChange={(event) => onChange({ ...value, payments: event.target.checked })}
        />
        <span>
          <b>Online payments through JazzCash</b>
          <span className="muted">
            Shoppers can pay by card, JazzCash wallet or shop voucher on JazzCash’s secure page. The
            store owner connects their own JazzCash account under Admin → Payments.
          </span>
        </span>
      </label>
    </div>
  );
}

export const taxLabel = (text) => {
  if (!text || text.mode === 'none') return 'Off';
  if (text.mode === 'federal') return `Federal, ${text.rate}%`;
  return `Provincial: ${meta.tax.provinces.find((province) => province.id === text.province)?.name || text.province}, ${text.rate}%`;
};

// The choice of mode and province, used on a store here and in the add-a-store steps. `value` is {mode, province, rate}.
export function TaxPicker({ value, onChange }) {
  const prov = meta.tax.provinces.find((province) => province.id === value.province);
  return (
    <div className="form">
      <div className="choice">
        <Radio
          name="taxmode"
          value="none"
          title="No sales tax"
          desc="Nothing is added or shown."
          checked={value.mode === 'none'}
          onChange={() => onChange({ ...value, mode: 'none' })}
        />
        <Radio
          name="taxmode"
          value="federal"
          title={`Federal sales tax (${meta.tax.federal.rate}%)`}
          desc="For stores that sell goods. Collected for the FBR."
          checked={value.mode === 'federal'}
          onChange={() => onChange({ ...value, mode: 'federal', rate: '' })}
        />
        <Radio
          name="taxmode"
          value="provincial"
          title="Provincial sales tax"
          desc="For stores that sell services. Collected for the province’s revenue authority."
          checked={value.mode === 'provincial'}
          onChange={() =>
            onChange({
              ...value,
              mode: 'provincial',
              province: value.province || meta.tax.provinces[0].id,
              rate: '',
            })
          }
        />
      </div>
      {value.mode === 'provincial' ? (
        <div className="form">
          <Field label="Province">
            <Select
              value={value.province || meta.tax.provinces[0].id}
              label="Province"
              block
              options={meta.tax.provinces.map((province) => ({
                value: province.id,
                label: `${province.name} (${province.rate}%)`,
              }))}
              onChange={(next) => onChange({ ...value, province: next, rate: '' })}
            />
          </Field>
          {prov ? (
            <div className="muted small">
              Collected for the {prov.authority}. The store starts at {prov.rate}%; the owner can
              change the rate later, because rates change with each Finance Act. Confirm the rate
              with the authority.
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
