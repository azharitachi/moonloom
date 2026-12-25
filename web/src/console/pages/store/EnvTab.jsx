import React, { useEffect, useState } from 'react';
import { act } from '../../lib/act.js';
import { api } from '../../lib/api.js';
import { bigStoreWhy, fmt, plural } from '../../lib/format.js';
import { doJob } from '../../lib/jobs.js';
import { pending as pendingPage, usePage } from '../../lib/usePage.jsx';
import { meta, refresh, useStore, useStoreStatus, useTurn } from '../../state/store.js';
import { IconWrap } from '../../ui/Field.jsx';
import Icon from '../../ui/Icon.jsx';
import Select from '../../ui/Select.jsx';
import { confirmBox } from '../../ui/dialogs.jsx';
import { toast } from '../../ui/ui.js';

// Environment: settings that differ from store to store.
const iconOf = (item) => {
  if (item.secret) return 'lock';
  if (item.kind === 'url') return 'link';
  return item.kind === 'number' ? 'hash' : 'text';
};
const cap = (text) => text[0].toUpperCase() + text.slice(1);

function IndexLine({ customer }) {
  const [info, setInfo] = useState(null);
  useEffect(() => {
    let live = true;
    let timer = 0;
    const poll = async () => {
      try {
        const response = await api('GET', `/api/customers/${customer.slug}/index-status`);
        if (!live) return;
        setInfo(response.on ? response : null);
        if (response.on && response.state !== 'ready')
          timer = setTimeout(poll, meta.polling?.indexStatus || 15000);
      } catch {
        if (live) setInfo(null);
      }
    };
    poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [customer.slug]);
  if (!info) return null;
  let text;
  if (info.state === 'ready')
    text = `Ready: ${info.products.toLocaleString()} products indexed${info.builtAt ? `, last updated ${fmt(info.builtAt)}` : ''}.`;
  else if (info.state === 'updating')
    text = `Ready (${info.products.toLocaleString()} products). Catching up with a recent change…`;
  else if (info.state === 'building')
    text = `Building the index… ${info.indexed.toLocaleString()} products done so far. Shoppers see the normal listing meanwhile.`;
  else
    text =
      'Waiting for the shop to start building the index. Shoppers see the normal listing meanwhile.';
  return (
    <p className="small" style={{ margin: '0 0 8px' }}>
      {text}
    </p>
  );
}

function LargeShopCard({ customer }) {
  const data = useStoreStatus(customer.slug);
  const st = data?.status;
  const products = st?.ok ? (st.usage?.products ?? null) : null;
  const limit = customer.largeShopAt || 10000;
  const why = st?.ok ? bigStoreWhy(customer, st.usage) : '';
  const toggle = async () => {
    const on = !customer.largeShop;
    if (
      !(await confirmBox(
        on ? 'Turn on large-shop mode?' : 'Turn off large-shop mode?',
        on
          ? 'The shop builds a search index in its database (a few minutes; shoppers keep seeing the normal listing meanwhile), a shared cache is made for it, and the store is published again. Shoppers are not interrupted.'
          : 'The shop goes back to the normal way of listing products and the store is published again. Nothing is lost.',
        on ? 'Turn on' : 'Turn off',
      ))
    )
      return;
    await act(
      () =>
        doJob('POST', `/api/customers/${customer.slug}/env`, {
          changes: [{ name: 'CATALOG_MODE', value: on ? 'indexed' : null, secret: false }],
        }),
      on ? 'Large-shop mode is on' : 'Large-shop mode is off',
      customer.slug,
    );
  };
  let intro;
  if (customer.largeShop)
    intro = (
      <p className="small" style={{ margin: '0 0 8px' }}>
        On. Searching and filtering are done by the database through a ready-made index, so the shop
        stays fast and light with many products. Changes you make show within seconds.
      </p>
    );
  else if (why)
    intro = (
      <div className="notice warn" style={{ marginBottom: 8 }}>
        This store has {why}. That is a lot for the normal way of listing products: turn this on to
        keep searching fast and the shop light.
      </div>
    );
  else
    intro = (
      <p className="small muted" style={{ margin: '0 0 8px' }}>
        {`For stores with more than ${limit.toLocaleString()} products or ${(customer.largeShopVariantsAt || 30000).toLocaleString()} variants${products !== null ? ` (this one has ${products.toLocaleString()} products${st.usage?.variants != null ? ` and ${st.usage.variants.toLocaleString()} variants` : ''})` : ''}. Smaller stores do not need it.`}
      </p>
    );
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <h2 className="env-g">Large-shop mode</h2>
      {intro}
      {customer.largeShop ? <IndexLine customer={customer} /> : null}
      <button
        type="button"
        className={customer.largeShop ? 'btn' : why ? 'btn p' : 'btn'}
        onClick={toggle}
      >
        {customer.largeShop ? 'Turn off' : 'Turn on large-shop mode'}
      </button>
    </div>
  );
}

function ItemRow({ item, pending, setPending }) {
  const changed = Object.hasOwn(pending, item.name);
  const put = (value, secret) => setPending({ ...pending, [item.name]: { value, secret } });
  const drop = () => {
    const next = { ...pending };
    delete next[item.name];
    setPending(next);
  };
  let ctl;
  if (item.options) {
    const original = item.value || '';
    ctl = (
      <div className="ctl">
        <Select
          value={pending[item.name] ? pending[item.name].value : item.value || item.fallback}
          label={item.label}
          block
          options={item.options.map((option) => ({
            value: option,
            label: option === item.fallback ? `${cap(option)} (default)` : cap(option),
          }))}
          onChange={(value) => (value === (original || item.fallback) ? drop() : put(value, false))}
        />
      </div>
    );
  } else if (item.secret) {
    const gone = pending[item.name]?.value === null;
    ctl = (
      <div className="ctl">
        <div className="row">
          <span className={`pill ${item.isSet ? 'ok' : 'gray'}`}>
            {item.isSet ? 'Set' : 'Not set'}
          </span>
          {item.isSet ? (
            <button
              type="button"
              className="btn s g"
              onClick={() => (gone ? drop() : put(null, true))}
            >
              {gone ? 'Will be removed. Undo' : 'Remove'}
            </button>
          ) : null}
        </div>
        <IconWrap name="lock">
          <input
            type="password"
            placeholder={item.isSet ? 'Type to replace' : item.example || 'Paste the value'}
            autoComplete="new-password"
            value={gone ? '' : (pending[item.name]?.value ?? '')}
            onChange={(event) => (event.target.value ? put(event.target.value, true) : drop())}
          />
        </IconWrap>
      </div>
    );
  } else {
    ctl = (
      <div className="ctl">
        <IconWrap name={iconOf(item)}>
          <input
            value={pending[item.name] ? (pending[item.name].value ?? '') : item.value}
            placeholder={item.fallback ? `Default: ${item.fallback}` : item.example || ''}
            onChange={(event) => {
              const text = event.target.value.trim();
              if (text === item.value) drop();
              else put(text === '' ? null : text, false);
              // keep what is typed, spaces and all, while the stored value is trimmed
            }}
          />
        </IconWrap>
      </div>
    );
  }
  return (
    <div className={`env-row${changed ? ' changed' : ''}`}>
      <div>
        <b>{item.label}</b>
        <div className="small muted" style={{ margin: '2px 0 4px' }}>
          {item.help}
        </div>
        <code className="envn">{item.name}</code>
      </div>
      {ctl}
    </div>
  );
}

function CustomSettings({ data, pending, setPending, added, setAdded }) {
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [secret, setSecret] = useState(true);
  const rows = [...data.custom.map((item) => ({ ...item, existing: true })), ...added];
  const add = () => {
    const key = name.trim();
    const text = value.trim();
    if (!/^[A-Z][A-Z0-9_]{1,60}$/.test(key)) {
      toast('Use capital letters, numbers and underscores, starting with a letter.', 'bad');
      return;
    }
    if (!text) {
      toast('Type a value.', 'bad');
      return;
    }
    if (
      data.custom.some((item) => item.name === key) ||
      added.some((item) => item.name === key) ||
      data.items.some((item) => item.name === key) ||
      data.managed.some((item) => item.name === key)
    ) {
      toast(`${key} already exists.`, 'bad');
      return;
    }
    setAdded([...added, { name: key, value: secret ? '' : text, secret }]);
    setPending({ ...pending, [key]: { value: text, secret } });
    setName('');
    setValue('');
  };
  const remove = (record, gone) => {
    const next = { ...pending };
    if (!record.existing) {
      setAdded(added.filter((one) => one !== record));
      delete next[record.name];
    } else if (gone) delete next[record.name];
    else next[record.name] = { value: null, secret: record.secret };
    setPending(next);
  };
  return (
    <div className="card">
      <h2 className="env-g">Your own settings</h2>
      <p className="small muted" style={{ margin: '0 0 6px' }}>
        For anything not listed above. The store&apos;s code only reads the names it knows, so use
        this when support asks you to.
      </p>
      <div>
        {rows.length ? (
          rows.map((record) => {
            const gone = pending[record.name]?.value === null;
            return (
              <div
                className={`env-row${!record.existing || gone ? ' changed' : ''}`}
                key={record.name}
              >
                <div>
                  <code className="envn" style={{ fontSize: 13, color: 'var(--ink)' }}>
                    {record.name}
                  </code>
                  {gone ? (
                    <span className="small" style={{ color: 'var(--bad)' }}>
                      {'  will be removed'}
                    </span>
                  ) : null}
                </div>
                <div className="row">
                  <span className="small muted" style={{ flex: 1, wordBreak: 'break-all' }}>
                    {record.secret ? 'Secret, hidden' : record.value || '(empty)'}
                  </span>
                  <button type="button" className="btn s g" onClick={() => remove(record, gone)}>
                    {gone ? 'Undo' : 'Remove'}
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <p className="small muted" style={{ margin: '6px 0' }}>
            None. Add one below if this store needs something special.
          </p>
        )}
      </div>
      <div className="row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
        <div style={{ flex: 1, minWidth: 150 }}>
          <input
            placeholder="MY_SETTING"
            value={name}
            onChange={(event) =>
              setName(event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))
            }
          />
        </div>
        <div style={{ flex: 1.5, minWidth: 180 }}>
          <input
            placeholder="Value"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </div>
        <label
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            fontWeight: 500,
          }}
        >
          <input
            type="checkbox"
            checked={secret}
            onChange={(event) => setSecret(event.target.checked)}
          />
          Keep secret
        </label>
        <button type="button" className="btn" onClick={add}>
          Add
        </button>
      </div>
    </div>
  );
}

function EnvForm({ customer, data }) {
  const { customers } = useStore();
  const [pending, setPending] = useState({});
  const [added, setAdded] = useState([]);
  const [all, setAll] = useState(false);
  const size = Object.keys(pending).length;
  const groups = [...new Set(data.items.map((item) => item.group))];
  const save = async () => {
    const changes = Object.entries(pending).map(([name, item]) => ({
      name,
      value: item.value,
      secret: item.secret,
    }));
    const hasPlain = changes.some((change) => !change.secret);
    let note = 'The store uses them the next time it starts.';
    if (customer.live) {
      if (!data.published)
        note = 'This store is not published yet, so the settings are applied when you publish it.';
      else
        note = hasPlain
          ? 'The store is published again so the new settings take effect. Shoppers are not interrupted.'
          : 'The keys are sent to Cloudflare and are live straight away.';
    } else if (customer.local)
      note = 'The store restarts on this computer so it uses the new settings.';
    if (
      !(await confirmBox(
        `Save ${plural(changes.length, 'change')}${all ? ' for every store' : ` for ${customer.name}`}?`,
        note,
        'Save changes',
      ))
    )
      return;
    await act(
      () => doJob('POST', `/api/customers/${customer.slug}/env`, { changes, all }),
      'Settings saved',
      customer.slug,
    );
  };
  let banner = 'Practice store: these settings apply when it runs on this computer.';
  if (data.live)
    banner = data.published
      ? 'Changes are applied to the live store when you save.'
      : 'This store is not published yet. Settings are saved now and applied when you publish it.';
  return (
    <>
      {customer.live ? <LargeShopCard customer={customer} /> : null}
      <div className="notice" style={{ marginBottom: 16 }}>
        {banner}
      </div>
      {groups.map((group) => (
        <div className="card" key={group}>
          <h2 className="env-g">{group}</h2>
          {data.items
            .filter((item) => item.group === group)
            .map((item) => (
              <ItemRow key={item.name} item={item} pending={pending} setPending={setPending} />
            ))}
        </div>
      ))}
      <CustomSettings
        data={data}
        pending={pending}
        setPending={setPending}
        added={added}
        setAdded={setAdded}
      />
      <div className="card">
        <h2 className="env-g">Managed by eStore Operations</h2>
        <p className="small muted" style={{ margin: '0 0 10px' }}>
          Set up automatically for every store. You do not need to touch these.
        </p>
        <div className="row">
          {data.managed.map((item) => (
            <span className="chipv" title={item.help} key={item.name}>
              <Icon name="lock" />
              {item.label}
              <code className="envn">{item.name}</code>
            </span>
          ))}
        </div>
      </div>
      <div className="savebar" style={{ display: size ? 'flex' : 'none' }}>
        <b>{plural(size, 'unsaved change')}</b>
        <span className="sp" />
        {customers.length > 1 ? (
          <label>
            <input
              type="checkbox"
              checked={all}
              onChange={(event) => setAll(event.target.checked)}
            />
            Do the same for every store
          </label>
        ) : null}
        <button type="button" className="btn g s" onClick={refresh}>
          Discard
        </button>
        <button type="button" className="btn p" onClick={save}>
          Save changes
        </button>
      </div>
    </>
  );
}

export default function EnvTab({ customer }) {
  const state = usePage(() => api('GET', `/api/customers/${customer.slug}/env`), [customer.slug]);
  const turn = useTurn();
  const wait = pendingPage(state);
  if (wait) return wait;
  return <EnvForm key={turn} customer={customer} data={state.data} />;
}
