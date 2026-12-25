import { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import FormSection from '../../shared/components/ui/FormSection.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { ErrorMessage, FormSkeleton } from '../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { formatPrice } from '../../shared/lib/format.js';
import './menu.css';

// Restaurant stores: the menu board. Mark a dish available or not with one switch, and open or close the kitchen.
export default function AdminMenu() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [minutes, setMinutes] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const load = (result) => {
    setData(result);
    setMinutes(String(result.prepMinutes));
  };
  useEffect(() => {
    adminApi.restaurant
      .board()
      .then(load)
      .catch((failure) => setError(failure.message));
  }, []);

  const run = async (job, message) => {
    setBusy(true);
    try {
      load(await job());
      if (message) toast(message);
    } catch (failure) {
      toast(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const shown = (data?.items || []).filter(
      (item) => !needle || `${item.name} ${item.category}`.toLowerCase().includes(needle),
    );
    const byCategory = new Map();
    for (const item of shown) {
      if (!byCategory.has(item.category)) byCategory.set(item.category, []);
      byCategory.get(item.category).push(item);
    }
    return [...byCategory.entries()];
  }, [data, query]);

  const out = (data?.items || []).filter((item) => !item.available).length;

  return (
    <div className="stack" style={{ gap: 16 }} data-testid="menu-page">
      <PageHeader
        title="Menu"
        subtitle="Switch a dish off when the kitchen has run out, and open or close the kitchen for orders."
      />
      {!data ? (
        error ? (
          <ErrorMessage message={error} />
        ) : (
          <FormSkeleton />
        )
      ) : (
        <>
          {!data.open && (
            <Callout tone="warn" title="The kitchen is closed">
              Shoppers can see the menu but cannot place orders until you open it again.
            </Callout>
          )}
          <FormSection
            title="Kitchen"
            description="Closing stops new orders straight away. Orders already placed are not affected."
          >
            <div className="menu-kitchen">
              <div className="menu-line">
                <div>
                  <strong>Taking orders</strong>
                  <div className="muted">{data.open ? 'Open' : 'Closed'}</div>
                </div>
                <Switch
                  label="Taking orders"
                  checked={data.open}
                  onChange={(value) =>
                    !busy &&
                    run(
                      () => adminApi.restaurant.kitchen({ open: value }),
                      value ? 'The kitchen is open' : 'The kitchen is closed',
                    )
                  }
                />
              </div>
              <div className="menu-prep">
                <Field
                  label="Ready in about (minutes)"
                  type="number"
                  inputMode="numeric"
                  min="5"
                  max="240"
                  value={minutes}
                  data-testid="menu-prep"
                  onChange={(event) => setMinutes(event.target.value)}
                />
                <Button
                  type="button"
                  loading={busy}
                  disabled={Number(minutes) === data.prepMinutes}
                  onClick={() =>
                    run(
                      () => adminApi.restaurant.kitchen({ prepMinutes: Number(minutes) }),
                      'Preparation time saved',
                    )
                  }
                >
                  Save time
                </Button>
              </div>
              <p className="muted menu-note">
                Shoppers see this at checkout, for example “Ready in about {data.prepMinutes}{' '}
                minutes”.
              </p>
            </div>
          </FormSection>

          <FormSection
            title="Dishes"
            description={
              out
                ? `${out} not available right now. Shoppers can see them but cannot add them to the cart.`
                : 'Everything is available.'
            }
          >
            <div className="menu-tools">
              <Field
                label="Find a dish"
                placeholder="Biryani, karahi…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <Button
                type="button"
                variant="ghost"
                disabled={busy || !out}
                onClick={() =>
                  run(
                    () => adminApi.restaurant.available({ all: true, available: true }),
                    'Everything is available again',
                  )
                }
              >
                Mark all available
              </Button>
            </div>
            {groups.length ? (
              groups.map(([category, items]) => (
                <div className="menu-group" key={category} data-testid="menu-group">
                  <h3>{category}</h3>
                  {items.map((item) => (
                    <div className="menu-row" key={item.id}>
                      {item.image ? (
                        <img className="mini" src={item.image} alt="" />
                      ) : (
                        <span className="mini" />
                      )}
                      <div className="menu-name">
                        <strong>{item.name}</strong>
                        <div className="muted">
                          {formatPrice(item.price)}
                          {!item.active && ' · hidden from the shop'}
                        </div>
                      </div>
                      <Badge tone={item.available ? 'ok' : 'danger'}>
                        {item.available ? 'Available' : 'Not available'}
                      </Badge>
                      <Switch
                        label={`${item.name} available`}
                        checked={item.available}
                        onChange={(value) =>
                          !busy &&
                          run(() =>
                            adminApi.restaurant.available({ ids: [item.id], available: value }),
                          )
                        }
                      />
                    </div>
                  ))}
                </div>
              ))
            ) : (
              <p className="muted">
                {data.items.length ? 'No dish matches that.' : 'Add dishes under Products first.'}
              </p>
            )}
          </FormSection>
        </>
      )}
    </div>
  );
}
