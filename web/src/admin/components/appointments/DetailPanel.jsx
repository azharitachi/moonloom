import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import Badge from '../ui/Badge.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { useConfirm } from '../../../shared/components/ui/Confirm.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { formatPrice } from '../../../shared/lib/format.js';
import {
  dayNumberOf,
  dayShort,
  dayText,
  hoursText,
  PAY_LABEL,
  range,
  STATUS_LABEL,
  STATUS_TONE,
  timeText,
  weekdayShort,
} from '../../../shared/lib/appointments.js';

// One appointment: who, when, what, the customer's history, and what the store can do (visited, did not come, move, cancel).
export default function DetailPanel({ id, onClose, config, onChanged }) {
  const confirm = useConfirm();
  const toast = useToast();
  const [item, setItem] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(null); // { days, day, start } while choosing a new time
  const [reason, setReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      setItem(await adminApi.appointments.get(id));
    } catch (failure) {
      setError(failure.message);
    }
  }, [id]);
  useEffect(() => {
    setItem(null);
    setMoving(null);
    setCancelling(false);
    setReason('');
    if (id) load();
  }, [id, load]);

  const run = async (job, message) => {
    setBusy(true);
    setError('');
    try {
      const next = await job();
      if (next?.id) setItem(next);
      toast(message);
      onChanged();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const mark = async (status) => {
    if (status === 'no_show') {
      const sure = await confirm({
        title: 'Mark as did not come?',
        text:
          config.noShowFeePercent > 0
            ? `A fee of ${config.noShowFeePercent}% of the price will be recorded. You can undo this.`
            : 'You can undo this.',
        confirmLabel: 'Did not come',
        danger: true,
      });
      if (!sure) return;
    }
    run(
      () => adminApi.appointments.status(id, status),
      {
        completed: 'Marked as visited',
        no_show: 'Marked as did not come',
        booked: 'Back to booked',
      }[status],
    );
  };

  const startMove = async () => {
    setError('');
    try {
      const result = await adminApi.appointments.times({
        providerId: item.providerId,
        productId: item.productId,
        ignore: item.id,
      });
      setMoving({ days: result.days, day: item.day, start: '' });
    } catch (failure) {
      setError(failure.message);
    }
  };

  const history = item?.history;
  const customer = item?.customer;
  const open = item?.status === 'booked';
  const slots = moving?.days.find((entry) => entry.day === moving.day)?.slots || [];

  return (
    <Sheet open={!!id} onClose={onClose} variant="drawer" title="Appointment">
      <div className="apx-panel" data-testid="appointment-detail">
        {error && (
          <Callout tone="danger" title="That did not work">
            {error}
          </Callout>
        )}
        {!item && !error && <p className="muted">Loading…</p>}
        {item && (
          <>
            <div className="apx-sum">
              <h3>{item.service}</h3>
              <p>
                {dayText(item.day)}, {range(item.start, item.end)} · {item.provider}
              </p>
              <div style={{ marginTop: 8 }}>
                <Badge tone={STATUS_TONE[item.status]}>{STATUS_LABEL[item.status]}</Badge>
              </div>
            </div>
            <dl className="apx-kv">
              <dt>Customer</dt>
              <dd>{customer.name}</dd>
              <dt>Phone</dt>
              <dd>
                <a href={`tel:${customer.phone}`}>{customer.phone}</a>
              </dd>
              {customer.email && (
                <>
                  <dt>Email</dt>
                  <dd>{customer.email}</dd>
                </>
              )}
              <dt>Takes</dt>
              <dd>{hoursText(item.duration)}</dd>
              <dt>Price</dt>
              <dd>{formatPrice(item.price)}</dd>
              <dt>Payment</dt>
              <dd>{PAY_LABEL[item.paymentMethod] || item.paymentMethod}</dd>
              <dt>Booking no.</dt>
              <dd>{item.number}</dd>
              <dt>Booked</dt>
              <dd>{item.source === 'store' ? 'By the store' : 'Online'}</dd>
              {item.note && (
                <>
                  <dt>Note</dt>
                  <dd>{item.note}</dd>
                </>
              )}
              {item.fee > 0 && (
                <>
                  <dt>Fee</dt>
                  <dd>{formatPrice(item.fee)}</dd>
                </>
              )}
              {item.status === 'cancelled' && (
                <>
                  <dt>Cancelled by</dt>
                  <dd>{item.cancelledBy === 'customer' ? 'The customer' : 'The store'}</dd>
                  {item.cancelReason && (
                    <>
                      <dt>Reason</dt>
                      <dd>{item.cancelReason}</dd>
                    </>
                  )}
                </>
              )}
            </dl>

            {history && (
              <div>
                <strong>This customer</strong>
                <div className="apx-hist" style={{ marginTop: 6 }} data-testid="customer-history">
                  <Badge tone="ok">{history.visits} visited</Badge>
                  <Badge tone={history.noShows ? 'danger' : 'neutral'}>
                    {history.noShows} did not come
                  </Badge>
                  <Badge tone="neutral">{history.cancelled} cancelled</Badge>
                  {history.upcoming > 0 && <Badge tone="info">{history.upcoming} coming up</Badge>}
                </div>
              </div>
            )}

            {open && !moving && !cancelling && (
              <div className="apx-actions">
                <Button onClick={() => mark('completed')} loading={busy} data-testid="mark-visited">
                  Customer visited
                </Button>
                <Button
                  variant="soft"
                  onClick={() => mark('no_show')}
                  disabled={busy}
                  data-testid="mark-noshow"
                >
                  Did not come
                </Button>
                <Button variant="soft" onClick={startMove} disabled={busy} data-testid="move-start">
                  Move
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setCancelling(true)}
                  disabled={busy}
                  data-testid="cancel-start"
                >
                  Cancel appointment
                </Button>
              </div>
            )}
            {(item.status === 'completed' || item.status === 'no_show') && (
              <div className="apx-actions">
                <Button variant="soft" onClick={() => mark('booked')} disabled={busy}>
                  Undo, back to booked
                </Button>
              </div>
            )}

            {cancelling && (
              <div className="apx-panel" data-testid="cancel-form">
                <Field
                  label="Reason"
                  optional
                  hint="The customer sees this in their email."
                  maxLength={200}
                  value={reason}
                  data-testid="cancel-reason"
                  onChange={(event) => setReason(event.target.value)}
                />
                <div className="apx-actions">
                  <Button
                    variant="danger"
                    loading={busy}
                    data-testid="cancel-confirm"
                    onClick={() =>
                      run(() => adminApi.appointments.cancel(id, reason), 'Appointment cancelled')
                    }
                  >
                    Cancel appointment
                  </Button>
                  <Button variant="ghost" onClick={() => setCancelling(false)}>
                    Keep it
                  </Button>
                </div>
              </div>
            )}

            {moving && (
              <div className="apx-panel" data-testid="move-form">
                <div className="apx-daystrip">
                  {moving.days.map((entry) => (
                    <button
                      key={entry.day}
                      type="button"
                      className="apx-chip"
                      aria-pressed={entry.day === moving.day}
                      disabled={!entry.slots.length}
                      onClick={() => setMoving({ ...moving, day: entry.day, start: '' })}
                    >
                      {weekdayShort(entry.day)}
                      <br />
                      {dayNumberOf(entry.day)}
                    </button>
                  ))}
                </div>
                <div className="apx-times">
                  {slots.map((slot) => (
                    <button
                      key={slot.start}
                      type="button"
                      className="apx-chip"
                      aria-pressed={slot.start === moving.start}
                      onClick={() => setMoving({ ...moving, start: slot.start })}
                    >
                      {timeText(slot.start)}
                    </button>
                  ))}
                  {!slots.length && (
                    <p className="muted">Nothing is free on {dayShort(moving.day)}.</p>
                  )}
                </div>
                <div className="apx-actions">
                  <Button
                    loading={busy}
                    disabled={!moving.start}
                    data-testid="move-confirm"
                    onClick={() =>
                      run(
                        () =>
                          adminApi.appointments.move(id, { day: moving.day, start: moving.start }),
                        'Appointment moved',
                      ).then(() => setMoving(null))
                    }
                  >
                    Move here
                  </Button>
                  <Button variant="ghost" onClick={() => setMoving(null)}>
                    Back
                  </Button>
                </div>
              </div>
            )}

            {history?.recent?.length > 0 && (
              <div>
                <strong>Earlier visits</strong>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                  {history.recent.map((entry) => (
                    <li key={`${entry.day}${entry.start}`}>
                      {dayShort(entry.day)}, {timeText(entry.start)} · {entry.service} ·{' '}
                      {STATUS_LABEL[entry.status]}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
