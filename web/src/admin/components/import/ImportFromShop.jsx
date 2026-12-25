import { useEffect, useRef, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import Callout from '../../../shared/components/ui/Callout.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';

const SHOW = 12; // messages listed in full; the rest are counted

function Messages({ items, tone, title }) {
  if (!items.length) return null;
  return (
    <Callout tone={tone} title={`${title} (${items.length})`}>
      <ul style={{ margin: 0, paddingLeft: 18 }}>
        {items.slice(0, SHOW).map((item, index) => (
          <li key={index}>
            {[item.sheet, item.row && `row ${item.row}`].filter(Boolean).join(' ') && ''}
            {item.message}
          </li>
        ))}
        {items.length > SHOW && <li>and {items.length - SHOW} more</li>}
      </ul>
    </Callout>
  );
}

// Move a shop here from another platform: connect, choose what to bring, run (or practise first), copy the pictures.
export default function ImportFromShop() {
  const toast = useToast();
  const [sources, setSources] = useState([]);
  const [sourceId, setSourceId] = useState('');
  const [creds, setCreds] = useState({});
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [want, setWant] = useState({ products: true, orders: true, images: true });
  const [rate, setRate] = useState('1');
  const [run, setRun] = useState(null);
  const stop = useRef(false);

  useEffect(() => {
    adminApi.migrate
      .sources()
      .then((result) => {
        setSources(result.sources);
        setSourceId(result.sources[0]?.id || '');
      })
      .catch((failure) => setError(failure.message));
  }, []);
  const source = sources.find((currentSource) => currentSource.id === sourceId);

  const connect = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await adminApi.migrate.test(sourceId, creds);
      setInfo(result);
      setWant((previousWant) => ({
        ...previousWant,
        products: result.access.products,
        orders: result.access.orders,
      }));
      setRate(result.currency === 'PKR' ? '1' : '');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const start = async (dry) => {
    stop.current = false;
    setError('');
    const state = {
      dry,
      step: '',
      done: { products: 0, orders: 0 },
      saved: 0,
      added: { orders: 0, skipped: 0 },
      warnings: [],
      errors: [],
      images: null,
      finished: false,
    };
    const update = (patch) => {
      Object.assign(state, patch);
      setRun({ ...state, warnings: [...state.warnings], errors: [...state.errors] });
    };
    update({});
    try {
      for (const entity of ['products', 'orders']) {
        if (!want[entity]) continue;
        let cursor = null;
        update({ step: entity });
        do {
          if (stop.current) throw new Error('Stopped. What was already saved stays.');
          const page = await adminApi.migrate.page(sourceId, {
            creds,
            entity,
            cursor,
            dry,
            rate: Number(rate) || 1,
          });
          cursor = page.next;
          state.done[entity] += page.read;
          if (entity === 'products' && page.applied) state.saved += page.count;
          if (entity === 'orders') {
            state.added.orders += page.added || 0;
            state.added.skipped += page.skipped || 0;
          }
          state.warnings.push(...(page.warnings || []));
          state.errors.push(...(page.errors || []));
          update({});
        } while (cursor);
      }
      if (!dry && want.products && want.images) {
        update({ step: 'images' });
        let skip = {};
        const sum = { copied: 0, failed: 0, remaining: 0 };
        for (;;) {
          if (stop.current) throw new Error('Stopped. What was already saved stays.');
          const copyImages = await adminApi.migrate.copyImages(skip);
          skip = copyImages.skip;
          sum.copied += copyImages.copied;
          sum.failed += copyImages.failed;
          sum.remaining = copyImages.remaining;
          update({ images: { ...sum } });
          if (!copyImages.remaining || (!copyImages.copied && !copyImages.failed)) break;
        }
      }
      update({ step: '', finished: true });
      toast(dry ? 'Practice run finished' : 'Everything is moved over');
    } catch (failure) {
      setError(failure.message);
      update({ step: '' });
    }
  };

  const total = (slug) => info?.counts?.[slug] || 0 || 1;
  const running = !!run && !run.finished && !!run.step;
  const wantAny = want.products || want.orders;
  const needRate = info && info.currency !== 'PKR';

  return (
    <div className="stack" style={{ gap: 16 }} data-testid="move-page">
      <ErrorMessage message={error} />

      <div className="card stack" style={{ gap: 12 }}>
        <strong>1. Connect your shop</strong>
        {sources.length > 1 && (
          <Select
            label="Where are you moving from?"
            value={sourceId}
            onChange={(value) => {
              setSourceId(value);
              setCreds({});
              setInfo(null);
            }}
            options={sources.map((currentSource) => ({
              value: currentSource.id,
              label: currentSource.name,
            }))}
          />
        )}
        {source && (
          <p className="muted" style={{ margin: 0 }}>
            {source.blurb}
          </p>
        )}
        {source?.fields.map((field) => (
          <Field
            key={field.key}
            label={field.label}
            hint={field.help}
            type={field.secret ? 'password' : 'text'}
            placeholder={field.placeholder}
            autoComplete="off"
            value={creds[field.key] || ''}
            onChange={(event) => setCreds({ ...creds, [field.key]: event.target.value })}
            data-testid={`move-${field.key}`}
          />
        ))}
        <p className="muted" style={{ margin: 0 }}>
          The access token is used while this page is open. It is not saved.
        </p>
        <div className="row">
          <Button loading={busy} disabled={running} onClick={connect} data-testid="move-connect">
            {info ? 'Connect again' : 'Connect'}
          </Button>
        </div>
      </div>

      {info && (
        <div className="card stack" style={{ gap: 12 }} data-testid="move-found">
          <strong>2. Choose what to bring</strong>
          <p style={{ margin: 0 }}>
            Connected to <strong data-testid="move-shop">{info.shop}</strong>:{' '}
            {info.counts.products} products and {info.counts.orders} orders.
          </p>
          <div className="row between">
            <span>Products and categories</span>
            <Switch
              label="Products and categories"
              checked={want.products}
              onChange={(value) => setWant({ ...want, products: value })}
            />
          </div>
          {!info.access.products && (
            <Callout tone="warn">
              The app has no permission to read products. Add read_products in Shopify and install
              it again.
            </Callout>
          )}
          <div className="row between">
            <span>Order history</span>
            <Switch
              label="Order history"
              checked={want.orders}
              onChange={(value) => setWant({ ...want, orders: value })}
            />
          </div>
          {!info.access.orders ? (
            <Callout tone="warn">
              The app has no permission to read orders. Add read_orders in Shopify and install it
              again.
            </Callout>
          ) : (
            !info.access.allOrders && (
              <Callout tone="info" title="Only the last 60 days of orders">
                Shopify shows an app only the last 60 days of orders unless it has the
                read_all_orders permission. Ask Shopify for it if you want the full history.
              </Callout>
            )
          )}
          <div className="row between">
            <span>Copy pictures into this shop (so they stay if the old shop closes)</span>
            <Switch
              label="Copy pictures"
              checked={want.images}
              onChange={(value) => setWant({ ...want, images: value })}
            />
          </div>
          {needRate && (
            <Field
              label={`Rupees for 1 ${info.currency}`}
              hint={`Your old shop sells in ${info.currency}. Prices are multiplied by this number.`}
              type="number"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
              data-testid="move-rate"
            />
          )}
          <Callout tone="info">
            Orders come over as past orders: stock is not changed and customers are not emailed. A
            customer who signs up here later with the same email and phone sees their old orders.
            Moving twice is safe: products are updated, and orders that are already here are
            skipped.
          </Callout>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Button
              variant="ghost"
              disabled={running || !wantAny || (needRate && !Number(rate))}
              onClick={() => start(true)}
              data-testid="move-practice"
            >
              Practice run (checks only, saves nothing)
            </Button>
            <Button
              disabled={running || !wantAny || (needRate && !Number(rate))}
              onClick={() => start(false)}
              data-testid="move-run"
            >
              Bring everything over
            </Button>
            {running && (
              <Button variant="ghost" onClick={() => (stop.current = true)}>
                Stop
              </Button>
            )}
          </div>
        </div>
      )}

      {run && (
        <div className="card stack" style={{ gap: 12 }} data-testid="move-progress">
          <strong>3. {run.dry ? 'Practice run' : 'Moving'}</strong>
          {['products', 'orders']
            .filter((item) => want[item])
            .map((item) => (
              <div key={item} className="stack" style={{ gap: 4 }}>
                <div className="row between">
                  <span>{item === 'products' ? 'Products' : 'Orders'}</span>
                  <span className="muted" data-testid={`move-${item}-count`}>
                    {run.done[item]} of {info.counts[item]}
                  </span>
                </div>
                <div className="progress">
                  <span
                    style={{
                      width: `${Math.min(100, Math.round((run.done[item] / total(item)) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          {run.images && (
            <p className="muted" style={{ margin: 0 }} data-testid="move-images">
              Pictures copied: {run.images.copied}
              {run.images.failed ? ` · ${run.images.failed} could not be copied` : ''}
            </p>
          )}
          <Messages items={run.errors} tone="danger" title="Needs fixing" />
          <Messages items={run.warnings} tone="warn" title="Worth a look" />
          {run.finished && (
            <Callout
              tone={run.errors.length ? 'warn' : 'ok'}
              title={run.dry ? 'Practice run finished' : 'Finished'}
            >
              <span data-testid="move-done">
                {run.dry
                  ? `Checked ${run.done.products} products and ${run.done.orders} orders. Nothing was saved.`
                  : `Moved ${run.saved} of ${run.done.products} products${want.orders ? ` and ${run.added.orders} orders${run.added.skipped ? ` (${run.added.skipped} were already here)` : ''}` : ''}.`}
              </span>
            </Callout>
          )}
        </div>
      )}
    </div>
  );
}
