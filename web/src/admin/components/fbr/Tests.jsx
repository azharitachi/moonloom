// The tests tab: runs the FBR sandbox scenarios.
import { useEffect, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import DataTable from '../DataTable.jsx';
import Badge from '../ui/Badge.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';

export function Tests({ data }) {
  const [result, setResult] = useState(null);
  const [buyer, setBuyer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const own = data.profiles.find((profile) => profile.is_default);
  const load = () =>
    adminApi.fbr
      .scenarios(own?.id)
      .then(setResult)
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    if (own) load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!own)
    return (
      <Callout tone="info" title="Enter your business first">
        The tests send sample invoices for your business. Fill in Setup, then come back.
      </Callout>
    );
  if (data.mode === 'production')
    return (
      <Callout tone="info" title="Tests are for the sandbox">
        Your store is sending live. Ask your service provider to switch back to the sandbox to run
        them.
      </Callout>
    );
  const run = async (body) => {
    setBusy(true);
    setError('');
    try {
      const scenarios = await adminApi.fbr.runScenarios({
        profile_id: own.id,
        buyer_ntn: buyer,
        ...body,
      });
      setResult(scenarios);
      toast('Tests finished');
    } catch (failure) {
      setError(failure.message);
    }
    setBusy(false);
  };
  const edit = async (store, key, value) => {
    try {
      setResult(await adminApi.fbr.saveScenario(own.id, store.id, { ...store, [key]: value }));
    } catch (failure) {
      setError(failure.message);
    }
  };
  const passed = result
    ? result.items.filter((item) => item.retail && item.status === 'passed').length
    : 0;
  return (
    <div className="stack" style={{ gap: 12 }}>
      <p className="muted">
        Before FBR gives a live token, each test that fits your business must succeed once in the
        sandbox. These send sample invoices, never real sales.
      </p>
      <ErrorMessage message={error} />
      {result && (
        <>
          <Field
            label="Buyer NTN for tests with a registered buyer"
            optional
            hint="Needed by the tests that sell to a registered business"
            value={buyer}
            onChange={(event) => setBuyer(event.target.value)}
            data-testid="fbr-buyer"
          />
          <div className="row" style={{ gap: 8 }}>
            <Button
              disabled={busy}
              onClick={() => run({ all: false })}
              data-testid="fbr-run-retail"
            >
              Run shop tests
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => run({ all: true })}>
              Run all tests
            </Button>
          </div>
          <p data-testid="fbr-passed">
            {passed} of {result.items.filter((item) => item.retail).length} shop tests passed
          </p>
          <DataTable
            rows={result.items}
            columns={[
              {
                key: 'name',
                label: 'Test',
                primary: true,
                render: (store) => (
                  <>
                    {store.id} · {store.name}
                    {!store.retail && <span className="muted"> · not for shops</span>}
                  </>
                ),
              },
              { key: 'sale_type', label: 'Sale type' },
              {
                key: 'hs_code',
                label: 'HS code',
                render: (store) => (
                  <input
                    className="input"
                    aria-label={`HS code for ${store.id}`}
                    defaultValue={store.hs_code}
                    onBlur={(event) =>
                      event.target.value !== store.hs_code &&
                      edit(store, 'hs_code', event.target.value)
                    }
                    style={{ maxWidth: 130 }}
                  />
                ),
              },
              {
                key: 'status',
                label: 'Result',
                render: (job) => (
                  <>
                    <Badge
                      tone={
                        job.status === 'passed'
                          ? 'ok'
                          : job.status === 'failed'
                            ? 'danger'
                            : 'neutral'
                      }
                    >
                      {job.status === 'passed'
                        ? 'Passed'
                        : job.status === 'failed'
                          ? 'Failed'
                          : 'Not run'}
                    </Badge>
                    {job.error && (
                      <div className="muted" style={{ fontSize: 12 }}>
                        {job.error}
                      </div>
                    )}
                  </>
                ),
              },
              {
                key: 'run',
                label: '',
                align: 'right',
                render: (store) => (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => run({ ids: [store.id] })}
                  >
                    Run
                  </Button>
                ),
              },
            ]}
          />
        </>
      )}
    </div>
  );
}
