import { useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import Badge from '../components/ui/Badge.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Chip from '../../shared/components/ui/Chip.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import Select from '../../shared/components/ui/Select.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { ErrorMessage, FormSkeleton } from '../../shared/components/ui/Feedback.jsx';
import { formatDate, formatPrice } from '../../shared/lib/format.js';

// What the owner reads at each step. The service does every step after the request.
const STEP = {
  requested: [
    'info',
    'Waiting for your invoice',
    'We will email you an invoice, usually within a day.',
  ],
  invoiced: [
    'warn',
    'Invoice sent',
    'Pay the invoice and your ads start soon after we see the payment.',
  ],
  paid: ['info', 'Paid', 'Thank you. We are setting your ads up.'],
  running: ['ok', 'Ads are running', 'Results appear here when the ads end.'],
  finished: ['ok', 'Finished', ''],
  cancelled: ['neutral', 'Cancelled', ''],
};

// Ads on Facebook, Instagram and TikTok, run for the store by the service: ask, pay one invoice, read the results here.
export default function AdminMarketing() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const load = () =>
    adminApi.marketing
      .list()
      .then(setData)
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    load();
  }, []);

  const cancel = async (request) => {
    if (
      !(await confirm({
        title: 'Cancel this request?',
        text: 'Nothing has been charged. You can ask again any time.',
        confirmLabel: 'Cancel request',
        danger: true,
      }))
    )
      return;
    try {
      await adminApi.marketing.cancel(request.id);
      toast('Request cancelled');
      load();
    } catch (failure) {
      setError(failure.message);
    }
  };

  return (
    <div className="stack" style={{ gap: 16 }} data-testid="marketing-page">
      <PageHeader
        title="Marketing"
        subtitle="We run ads for your store on Facebook, Instagram and TikTok."
      >
        <Button onClick={() => setOpen(true)} data-testid="mk-ask">
          Ask for ads
        </Button>
      </PageHeader>
      <Callout tone="tip" title="How it works">
        Tell us what to promote and how much to spend. We send one invoice for the ad budget plus
        our fee. After you pay we make the ads, run them and show you the results here. You never
        touch an ad account.
      </Callout>
      <ErrorMessage message={error} />
      {!data ? (
        <FormSkeleton fields={3} />
      ) : !data.requests.length ? (
        <p className="muted">No ads yet. Press “Ask for ads” to start.</p>
      ) : (
        data.requests.map((request) => (
          <RequestCard
            key={request.id}
            request={request}
            options={data.options}
            onCancel={cancel}
          />
        ))
      )}
      {data && (
        <AskSheet
          open={open}
          options={data.options}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            toast('Request sent. We will email your invoice.');
            load();
          }}
        />
      )}
    </div>
  );
}

function RequestCard({ request, options, onCancel }) {
  const [tone, label, text] = STEP[request.status];
  const where = request.platforms.map((item) => options.platforms[item]).join(', ');
  const result = request.results;
  return (
    <section
      className="card stack"
      style={{ gap: 8 }}
      data-testid="mk-request"
      data-status={request.status}
    >
      <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
        <b>{request.target_name}</b>
        <Badge tone={tone}>{label}</Badge>
      </div>
      <div className="muted">
        {options.goals[request.goal]} · {where} · {request.days} days · asked{' '}
        {formatDate(request.created_at)}
      </div>
      <div>
        Ads {formatPrice(request.budget)} + our fee {formatPrice(request.fee)} ={' '}
        <b>{formatPrice(request.total)}</b>
        {request.invoice_no ? <span className="muted"> · invoice {request.invoice_no}</span> : null}
      </div>
      {text ? <div className="muted">{text}</div> : null}
      {result ? (
        <dl className="row" style={{ gap: 20, flexWrap: 'wrap' }} data-testid="mk-results">
          {[
            ['Spent on ads', formatPrice(result.spent)],
            ['People reached', Number(result.reach).toLocaleString()],
            ['Visits to your store', Number(result.clicks).toLocaleString()],
            ['Orders', Number(result.orders).toLocaleString()],
            ['Sales', formatPrice(result.revenue)],
          ].map(([name, value]) => (
            <div key={name}>
              <dt className="muted">{name}</dt>
              <dd style={{ margin: 0 }}>
                <b>{value}</b>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {result?.note ? <div className="muted">{result.note}</div> : null}
      {request.status === 'requested' ? (
        <div>
          <Button variant="soft" onClick={() => onCancel(request)}>
            Cancel request
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function AskSheet({ open, options, onClose, onDone }) {
  const [goal, setGoal] = useState('sales');
  const [kind, setKind] = useState('store');
  const [targetId, setTargetId] = useState('');
  const [targets, setTargets] = useState(null);
  const [platforms, setPlatforms] = useState(['facebook', 'instagram']);
  const [budget, setBudget] = useState(String(options.budgets[1]));
  const [days, setDays] = useState(options.days[1]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open && !targets)
      adminApi.marketing
        .targets()
        .then(setTargets)
        .catch((failure) => setError(failure.message));
  }, [open, targets]);

  const amount = Math.round(Number(budget) || 0);
  const fee = Math.round((amount * options.feePercent) / 100);
  const toggle = (item) =>
    setPlatforms((now) =>
      now.includes(item) ? now.filter((name) => name !== item) : [...now, item],
    );
  const choices =
    kind === 'product' ? targets?.products : kind === 'promotion' ? targets?.promotions : [];

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await adminApi.marketing.create({
        goal,
        kind,
        targetId,
        platforms,
        budget: amount,
        days,
        note,
      });
      onDone();
    } catch (failure) {
      setError(failure.message);
    }
    setBusy(false);
  };

  return (
    <Sheet open={open} onClose={onClose} variant="drawer" title="Ask for ads">
      <div className="stack" style={{ gap: 16 }} data-testid="mk-form">
        <ErrorMessage message={error} />
        <section className="stack" style={{ gap: 8 }}>
          <b>What are the ads for?</b>
          <Segmented
            value={goal}
            onChange={setGoal}
            options={Object.entries(options.goals).map(([value, label]) => ({ value, label }))}
          />
        </section>
        <section className="stack" style={{ gap: 8 }}>
          <b>What should we promote?</b>
          <Segmented
            value={kind}
            onChange={(value) => {
              setKind(value);
              setTargetId('');
            }}
            options={[
              { value: 'store', label: 'My store' },
              { value: 'product', label: 'A product' },
              { value: 'promotion', label: 'A promotion' },
            ]}
          />
          {kind !== 'store' && (
            <Select
              value={targetId}
              onChange={setTargetId}
              placeholder={kind === 'product' ? 'Choose a product' : 'Choose a promotion'}
              options={(choices || []).map((item) => ({ value: item.id, label: item.name }))}
            />
          )}
        </section>
        <section className="stack" style={{ gap: 8 }}>
          <b>Where should the ads show?</b>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {Object.entries(options.platforms).map(([value, label]) => (
              <Chip
                key={value}
                active={platforms.includes(value)}
                onClick={() => toggle(value)}
                data-testid={`mk-${value}`}
              >
                {label}
              </Chip>
            ))}
          </div>
        </section>
        <section className="stack" style={{ gap: 8 }}>
          <b>How much to spend on ads?</b>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {options.budgets.map((value) => (
              <Chip key={value} active={amount === value} onClick={() => setBudget(String(value))}>
                {formatPrice(value)}
              </Chip>
            ))}
          </div>
          <Field
            label="Or type an amount"
            type="number"
            inputMode="numeric"
            value={budget}
            onChange={(event) => setBudget(event.target.value)}
            data-testid="mk-budget"
          />
        </section>
        <section className="stack" style={{ gap: 8 }}>
          <b>For how long?</b>
          <Segmented
            value={days}
            onChange={setDays}
            options={options.days.map((value) => ({ value, label: `${value} days` }))}
          />
        </section>
        <Field
          label="Anything we should know?"
          optional
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
        />
        <Callout tone="info" title={`You pay ${formatPrice(amount + fee)}`}>
          {formatPrice(amount)} goes to the ads and {formatPrice(fee)} is our fee (
          {options.feePercent}%). You pay one invoice before anything starts.
        </Callout>
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="soft" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={send} disabled={busy} data-testid="mk-send">
            Send request
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
