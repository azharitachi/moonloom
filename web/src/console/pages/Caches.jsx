import React, { useState } from 'react';
import { api } from '../lib/api.js';
import { fmt } from '../lib/format.js';
import { pending, usePage } from '../lib/usePage.jsx';
import { refresh } from '../state/store.js';
import Select from '../ui/Select.jsx';
import { confirmBox, failBox } from '../ui/dialogs.jsx';
import { toast } from '../ui/ui.js';

// what is remembered, and making it forget (owners and admins)
const remembered = { slug: '' };

const ageText = (seconds) => {
  if (seconds === null) return 'old answer, waiting for a fresh one';
  if (seconds < 90) return `${seconds} seconds ago`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} minutes ago`;
  return `${Math.round(seconds / 3600)} hours ago`;
};

function ConsoleCard({ data }) {
  const clear = async (slug) => {
    await api('POST', '/api/cache/console/clear', slug ? { slug } : {});
    toast(
      slug
        ? 'Forgotten. It is asked again next time.'
        : 'All forgotten. Each is asked again next time.',
    );
    refresh();
  };
  return (
    <div className="card" data-testid="cache-console">
      <div className="row">
        <h2 style={{ margin: 0 }}>The Console’s own memory</h2>
        <span className="sp" />
        {data.console.length ? (
          <button
            type="button"
            className="btn"
            data-testid="cache-console-clear-all"
            onClick={() => clear('')}
          >
            Forget all
          </button>
        ) : null}
      </div>
      <p className="muted">
        Asking a live database takes a few seconds, so the Console remembers each store’s status
        (plan, expiry, usage). Forgetting makes the next look ask the store again.
      </p>
      {data.console.length ? (
        <table>
          <tbody>
            <tr>
              {['Store', 'Asked', ''].map((text, index) => (
                <th key={text || index}>{text}</th>
              ))}
            </tr>
            {data.console.map((entry) => (
              <tr key={entry.slug}>
                <td>
                  <b>{entry.name}</b>
                </td>
                <td className="muted">{ageText(entry.ageSeconds)}</td>
                <td style={{ textAlign: 'right' }}>
                  <button type="button" className="btn s" onClick={() => clear(entry.slug)}>
                    Forget
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted" style={{ margin: 0 }}>
          Nothing remembered right now.
        </p>
      )}
    </div>
  );
}

function StoreCard({ data, slug, pick }) {
  const state = usePage(
    () => (slug ? api('GET', `/api/cache/${slug}`) : Promise.resolve(null)),
    [slug],
  );
  const [picked, setPicked] = useState(new Set());
  const name = data.stores.find((item) => item.slug === slug)?.name || slug;
  const selector = (
    <Select
      value={slug}
      label="Store"
      options={data.stores.map((item) => ({ value: item.slug, label: item.name }))}
      onChange={pick}
    />
  );
  let body = <p className="muted">Looking…</p>;
  if (!slug) body = <p className="muted">No stores yet.</p>;
  else if (state.error && !state.data)
    body = <div className="notice bad">{state.error.message}</div>;
  else if (state.data) {
    const info = state.data;
    const kv = info.kv || {};
    const run = async (request, done) => {
      try {
        const out = await api('POST', `/api/cache/${slug}/invalidate`, request);
        toast(done(out));
        setPicked(new Set());
        refresh();
      } catch (error) {
        await failBox(error);
      }
    };
    body = (
      <>
        <div className="row">
          <h2 style={{ margin: 0 }}>What the shop remembers</h2>
          {selector}
          <span className="sp" />
          <button
            type="button"
            className="btn p"
            data-testid="cache-invalidate-all"
            onClick={async () => {
              if (
                await confirmBox(
                  `Make ${name} forget everything?`,
                  'The shop drops its remembered lists and search answers and rebuilds its product index. Shoppers may see slightly slower pages for a minute while it fills again. No data is lost.',
                  'Invalidate everything',
                  true,
                )
              )
                run(
                  { what: 'all' },
                  (out) => `Done. The shop’s data version is now ${out.dataVersion}.`,
                );
            }}
          >
            Invalidate everything
          </button>
        </div>
        <table style={{ marginTop: 10 }}>
          <tbody>
            <tr>
              {['Where', 'What is in it', 'Now'].map((text) => (
                <th key={text}>{text}</th>
              ))}
            </tr>
            <tr>
              <td>
                <b>Inside the running shop</b>
              </td>
              <td>
                Product catalogue, settings, deals and small lists. Each running copy of the shop
                keeps its own, so they cannot be listed here. They drop at once when the data
                version goes up.
              </td>
              <td>{info.dataVersion === null ? 'unknown' : `data version ${info.dataVersion}`}</td>
            </tr>
            <tr>
              <td>
                <b>Product index</b>
              </td>
              <td>Large-shop mode: the prepared product list used for search and filters.</td>
              <td>
                {info.index.on
                  ? `${info.index.state}${info.index.products ? `, ${info.index.products} products` : ''}${info.index.builtAt ? `, built ${fmt(info.index.builtAt)}` : ''}`
                  : 'not used'}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="row" style={{ marginTop: 16 }}>
          <h3 style={{ margin: 0 }}>Shared cache (search answers and filter counts)</h3>
          <span className="sp" />
          <button
            type="button"
            className="btn s d"
            disabled={!picked.size}
            data-testid="cache-delete-picked"
            onClick={async () => {
              if (
                await confirmBox(
                  `Delete ${picked.size} cached answer${picked.size === 1 ? '' : 's'}?`,
                  'They are worked out again the next time a shopper asks. Nothing is lost.',
                  'Delete',
                  true,
                )
              )
                run({ what: 'kv-keys', keys: [...picked] }, (out) => `${out.deleted} deleted.`);
            }}
          >
            Delete chosen
          </button>
          {kv.available && kv.count ? (
            <button
              type="button"
              className="btn s d"
              data-testid="cache-empty-kv"
              onClick={async () => {
                if (
                  await confirmBox(
                    `Empty the shared cache of ${name}?`,
                    'Every stored search answer is deleted and worked out again when needed. The product index is not touched.',
                    'Empty it',
                    true,
                  )
                )
                  run({ what: 'kv-all' }, (out) => `${out.deleted} deleted.`);
              }}
            >
              Empty it
            </button>
          ) : null}
        </div>
        {kv.available ? (
          <>
            <p className="muted">
              {`${kv.count}${kv.countIsMinimum ? '+' : ''} stored answer${kv.count === 1 ? '' : 's'}. Their names include the data version, so after a change the old ones are never asked for again and expire by themselves.${kv.count > kv.keys.length ? ` The first ${kv.keys.length} are shown.` : ''}`}
            </p>
            {kv.keys.length ? (
              <table>
                <tbody>
                  <tr>
                    {['', 'Name', 'Expires'].map((text, index) => (
                      <th key={text || index}>{text}</th>
                    ))}
                  </tr>
                  {kv.keys.map((entry) => (
                    <tr key={entry.name}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Choose ${entry.name}`}
                          checked={picked.has(entry.name)}
                          onChange={(event) => {
                            const next = new Set(picked);
                            if (event.target.checked) next.add(entry.name);
                            else next.delete(entry.name);
                            setPicked(next);
                          }}
                        />
                      </td>
                      <td style={{ wordBreak: 'break-all', fontFamily: 'monospace', fontSize: 12 }}>
                        {entry.name}
                      </td>
                      <td className="muted">
                        {entry.expiresAt ? fmt(entry.expiresAt) : 'when the data version changes'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </>
        ) : (
          <p className="muted">{kv.reason || 'Not available.'}</p>
        )}
      </>
    );
  }
  return (
    <div className="card" data-testid="cache-store">
      {body}
    </div>
  );
}

export default function Caches() {
  const state = usePage(() => api('GET', '/api/cache'));
  const [slug, setSlug] = useState(remembered.slug);
  const wait = pending(state);
  if (wait) return wait;
  const { data } = state;
  const current = data.stores.some((item) => item.slug === slug)
    ? slug
    : data.stores[0]?.slug || '';
  remembered.slug = current;
  return (
    <>
      <div className="head">
        <div>
          <h1>Caches</h1>
          <p className="lead">
            See what is remembered and make it forget. Use this when a store shows something old, or
            after changing something behind the app’s back.
          </p>
        </div>
      </div>
      <ConsoleCard data={data} />
      <StoreCard data={data} slug={current} pick={setSlug} key={current} />
    </>
  );
}
