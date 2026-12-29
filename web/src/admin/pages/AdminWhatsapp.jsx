import { useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import FormSection, { MoreDetails, withDetails } from '../../shared/components/ui/FormSection.jsx';
import StatCard from '../../shared/components/ui/StatCard.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { ErrorMessage, FormSkeleton } from '../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import './whatsapp.css';

const TONE = { sent: 'info', delivered: 'ok', read: 'ok', failed: 'danger', skipped: 'warn' };
const STATUS = {
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Read',
  failed: 'Failed',
  skipped: 'Not sent',
};
const day = (iso) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
const KIND = {
  topup: 'Credits added',
  use: 'Message sent',
  refund: 'Given back',
  adjust: 'Adjusted',
};

function AdminWhatsapp() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [support, setSupport] = useState(null);
  const toast = useToast();

  useEffect(() => {
    adminApi.whatsapp
      .overview()
      .then(setData)
      .catch((failure) => setError(failure.message));
    adminApi
      .subscription()
      .then((result) => setSupport(result.subscription?.support || null))
      .catch(() => {});
  }, []);

  const flip = async (key, value) => {
    setBusy(true);
    try {
      setData(await adminApi.whatsapp.save({ events: { [key]: value } }));
    } catch (failure) {
      toast(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const sendTest = async () => {
    setBusy(true);
    try {
      const result = await adminApi.whatsapp.test(phone);
      setData(result);
      const sent = result.result?.status === 'sent';
      toast(
        sent
          ? 'Test message sent. It used one credit.'
          : `Not sent: ${result.result?.error || 'try again'}`,
      );
    } catch (failure) {
      toast(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const contact = support?.whatsapp || support?.phone || support?.email;
  return (
    <div className="stack" style={{ gap: 16 }} data-testid="whatsapp-page">
      <PageHeader
        title="WhatsApp messages"
        subtitle="Send shoppers an order update on WhatsApp. Each message uses one credit."
      />
      {!data ? (
        error ? (
          <ErrorMessage message={error} />
        ) : (
          <FormSkeleton />
        )
      ) : !data.enabled ? (
        <Callout tone="info" title="WhatsApp messages are not switched on for this store">
          Ask your service provider to turn them on.
        </Callout>
      ) : (
        <>
          {!data.connected && (
            <Callout tone="warn" title="WhatsApp is not connected yet">
              Your service provider still has to connect the sending number. Until then no message
              goes out and no credit is used.
            </Callout>
          )}
          {data.credits.balance < 1 && (
            <Callout tone="warn" title="You are out of credits" icon="clock">
              No WhatsApp messages go out until you add credits.
              {contact ? ` Contact ${support.name || 'your service provider'} on ${contact}.` : ''}
            </Callout>
          )}
          <div className="wa-stats" data-testid="wa-stats">
            <StatCard
              label="Credits left"
              value={data.credits.balance}
              tone={data.credits.balance < 1 ? 'danger' : 'ok'}
              icon="chat"
              hint="One credit = one message. They never expire."
            />
            <StatCard
              label={`Carried over to ${data.credits.month}`}
              value={data.credits.carried}
              hint="What was left from earlier months"
            />
            <StatCard label="Added this month" value={data.credits.added} />
            <StatCard label="Used this month" value={data.credits.used} />
          </div>
          <p className="muted wa-note">
            Credits carry over: what you do not use this month is still there next month.
            {contact
              ? ` To add credits, contact ${support?.name || 'your service provider'} on ${contact}.`
              : ' To add credits, contact your service provider.'}
          </p>

          <FormSection
            title="What to send"
            description="Only shoppers who tick “Send me order updates on WhatsApp” at checkout get messages."
          >
            <div className="stack" style={{ gap: 12 }}>
              {data.eventList.map((item) => (
                <div className="wa-event" key={item.key}>
                  <div>
                    <strong>{item.label}</strong>
                    <div className="muted">{item.hint}</div>
                  </div>
                  <Switch
                    label={item.label}
                    checked={!!data.events[item.key]}
                    onChange={(value) => !busy && flip(item.key, value)}
                  />
                </div>
              ))}
            </div>
          </FormSection>

          <MoreDetails hint="Optional. Tools and history." />
          <FormSection
            optional
            title="Send a test"
            summary="Send yourself a sample message"
            description="Sends a sample order confirmation to a WhatsApp number. It uses one credit."
          >
            <div className="wa-test">
              <Field
                label="WhatsApp number"
                type="tel"
                inputMode="tel"
                placeholder="0300 1234567"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
              <Button type="button" onClick={sendTest} loading={busy} disabled={!phone.trim()}>
                Send test
              </Button>
            </div>
          </FormSection>

          <FormSection
            optional
            title="Recent messages"
            summary={data.messages?.length ? `${data.messages.length} recent` : 'None yet'}
            description="The latest 30. A failed message gives its credit back."
          >
            {data.messages.length ? (
              <div className="wa-list" data-testid="wa-messages">
                {data.messages.map((item) => (
                  <div className="wa-row" key={item.id}>
                    <div>
                      <strong>{item.label}</strong>
                      <div className="muted">
                        {item.order_number ? `Order ${item.order_number} · ` : ''}
                        {item.to_phone} · {day(item.created_at)}
                      </div>
                      {item.error && <div className="wa-error">{item.error}</div>}
                    </div>
                    <Badge tone={TONE[item.status] || 'neutral'}>
                      {STATUS[item.status] || item.status}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">
                No messages yet. They appear here when shoppers who asked for updates order.
              </p>
            )}
          </FormSection>

          <FormSection
            optional
            title="Credit history"
            summary="Every time credits were added or used"
            description="Every time credits were added or used."
          >
            {data.ledger.length ? (
              <div className="wa-list" data-testid="wa-ledger">
                {data.ledger.map((item) => (
                  <div className="wa-row" key={item.id}>
                    <div>
                      <strong>{KIND[item.kind] || item.kind}</strong>
                      <div className="muted">
                        {day(item.created_at)}
                        {item.note ? ` · ${item.note}` : ''}
                      </div>
                    </div>
                    <strong className={item.credits > 0 ? 'wa-plus' : ''}>
                      {item.credits > 0 ? `+${item.credits}` : item.credits}
                    </strong>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">Nothing yet.</p>
            )}
          </FormSection>
        </>
      )}
    </div>
  );
}

export default withDetails(AdminWhatsapp);
