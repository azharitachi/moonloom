import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFeatures } from '../../../shared/hooks/useSettings.js';
import { adminApi } from '../../api/adminApi.js';
import { formatDateTime, formatPrice } from '../../../shared/lib/format.js';
import { PRACTICE_STEPS, RTO_LABEL, SHIP_LABEL, SHIP_TONE } from '../../../shared/lib/courier.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Badge from '../ui/Badge.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../../shared/components/ui/Confirm.jsx';

const isActive = (status) => status.status !== 'cancelled' && status.rto_state !== 'received';

// Courier booking and the parcel's journey, inside an open order.
// `api` is who is asking: the owner (default) or a branch's staff (branchApi), which has the same four calls under other names.
const OWNER = {
  ship: (id, value) => adminApi.orders.ship(id, value),
  cancel: (id) => adminApi.couriers.cancel(id),
  advance: (id, text) => adminApi.couriers.advance(id, text),
  receiveReturn: (id) => adminApi.couriers.receiveReturn(id),
};
export default function CourierPanel({ order, couriers, customerRto, busy, act, api = OWNER }) {
  const confirm = useConfirm();
  const { couriers: courierMode } = useFeatures();
  const [courier, setCourier] = useState('');
  const [grams, setGrams] = useState('');
  const [note, setNote] = useState('');
  const ships = order.shipments || [];
  const cur = ships.find(isActive);
  const past = ships.filter((ship) => !isActive(ship));
  const canBook =
    !cur &&
    ['pending', 'confirmed', 'shipped'].includes(order.status) &&
    order.fulfilment?.method !== 'walkin';
  const pick =
    courier ||
    couriers.find((currentCourier) => currentCourier.is_default)?.id ||
    couriers[0]?.id ||
    '';
  if (!cur && !past.length && (!canBook || !courierMode)) return null; // a manual store has no courier module: the Ship form below does the job

  const cancel = async () => {
    if (
      !(await confirm({
        title: `Cancel the booking with ${cur.courier_name}?`,
        text: 'The order goes back to confirmed and you can book it again.',
        confirmLabel: 'Cancel booking',
        cancelLabel: 'Keep booking',
        danger: true,
      }))
    )
      return;
    act(() => api.cancel(cur.id), 'Booking cancelled').catch(() => {});
  };
  const received = async () => {
    if (
      !(await confirm({
        title: 'Parcel is back with you?',
        text: 'The items go back to stock and the order is cancelled. A cash order was never paid, so there is nothing to refund.',
        confirmLabel: 'Yes, restock it',
      }))
    )
      return;
    act(() => api.receiveReturn(cur.id), 'Back in stock').catch(() => {});
  };

  return (
    <div className="card stack" style={{ gap: 10 }} data-testid="courier-panel">
      <strong>Courier</strong>
      {cur && (
        <>
          <div className="row between" style={{ flexWrap: 'wrap', gap: 6 }}>
            <span>
              {cur.courier_name}
              {cur.mode === 'mock' ? ' (practice)' : ''} ·{' '}
              <strong data-testid="ship-tracking">{cur.tracking_number}</strong>
            </span>
            <Badge tone={SHIP_TONE[cur.status]}>
              <span data-testid="ship-status">{SHIP_LABEL[cur.status]}</span>
            </Badge>
          </div>
          <p className="muted" style={{ margin: 0 }}>
            {cur.cod_amount > 0
              ? `Courier collects ${formatPrice(cur.cod_amount)} at the door${cur.cod_status === 'collected' ? ' (collected)' : cur.cod_status === 'settled' ? ' (paid to you)' : ''}.`
              : 'Nothing to collect at the door.'}
            {cur.attempts > 0 &&
              ` · ${cur.attempts} failed ${cur.attempts === 1 ? 'attempt' : 'attempts'}`}
            {cur.label_url && (
              <>
                {' · '}
                <a href={cur.label_url} target="_blank" rel="noreferrer">
                  Print label
                </a>
              </>
            )}
          </p>
          {cur.rto_state !== 'none' && (
            <Callout tone="warn" title={RTO_LABEL[cur.rto_state]}>
              {cur.fail_reason ? `Last courier note: ${cur.fail_reason}. ` : ''}
              When the parcel is in your hands, restock it so the items can be sold again.
              <div style={{ marginTop: 8 }}>
                <Button size="sm" loading={busy} onClick={received} data-testid="ship-received">
                  Parcel is back, restock
                </Button>
              </div>
            </Callout>
          )}
          {cur.status === 'delivery_failed' && cur.rto_state === 'none' && (
            <Callout tone="warn" title="Delivery failed">
              {cur.fail_reason || 'The courier could not deliver.'} Call the customer. Most couriers
              try again, then send the parcel back.
            </Callout>
          )}
          <ol className="muted" style={{ margin: 0, paddingLeft: 18 }} data-testid="ship-events">
            {[...cur.events].reverse().map((error, index) => (
              <li key={index}>
                {error.raw_status || SHIP_LABEL[error.status]} · {formatDateTime(error.at)}
              </li>
            ))}
          </ol>
          {cur.mode === 'mock' &&
            !['delivered', 'cancelled'].includes(cur.status) &&
            cur.rto_state !== 'received' && (
              <div className="stack" style={{ gap: 6 }}>
                <span className="muted">Practice courier: move the parcel along.</span>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {PRACTICE_STEPS.map(([raw, label]) => (
                    <Button
                      key={raw}
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => act(() => api.advance(cur.id, raw), label).catch(() => {})}
                      data-testid={`advance-${label.toLowerCase().replace(/\s+/g, '-')}`}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          {['booked'].includes(cur.status) && (
            <div className="row">
              <Button
                size="sm"
                variant="ghost"
                loading={busy}
                onClick={cancel}
                data-testid="ship-cancel"
              >
                Cancel booking
              </Button>
            </div>
          )}
        </>
      )}
      {canBook &&
        courierMode &&
        (couriers.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No courier is set up yet.{' '}
            {api === OWNER ? (
              <>
                <Link to="/admin/couriers?tab=setup">Set up PostEx, TCS or Leopards</Link>, or add
                tracking by hand below.
              </>
            ) : (
              'Ask the owner to set up a courier, or add tracking by hand.'
            )}
          </p>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            {customerRto > 0 && (
              <Callout tone="warn" title="Parcels came back from this phone before">
                {customerRto} earlier {customerRto === 1 ? 'parcel' : 'parcels'} to this number came
                back
                {order.payment_method === 'cod'
                  ? '. Consider calling to confirm before sending a cash order.'
                  : '.'}
              </Callout>
            )}
            <Select
              label="Courier"
              value={pick}
              onChange={setCourier}
              options={couriers.map((currentCourier) => ({
                value: currentCourier.id,
                label: `${currentCourier.name}${currentCourier.mode === 'mock' ? ' (practice)' : currentCourier.mode === 'test' ? ' (test)' : ''}`,
              }))}
            />
            <Field
              label="Parcel weight"
              suffix="grams"
              type="number"
              optional
              hint="Leave empty to use the default."
              value={grams}
              onChange={(event) => setGrams(event.target.value)}
              data-testid="ship-grams"
            />
            <Field
              label="Note for the courier"
              optional
              value={note}
              maxLength={200}
              onChange={(event) => setNote(event.target.value)}
            />
            <p className="muted" style={{ margin: 0 }}>
              {order.payment_method === 'cod' && order.payment?.status !== 'paid'
                ? `The courier will collect ${formatPrice(order.total)} at the door.`
                : 'Already paid. The courier collects nothing.'}
            </p>
            <div className="row">
              <Button
                loading={busy}
                onClick={() =>
                  act(
                    () =>
                      api.ship(order.id, {
                        courier: pick,
                        grams: grams ? Number(grams) : undefined,
                        note,
                      }),
                    'Booked with the courier',
                  )
                    .then(() => {
                      setGrams('');
                      setNote('');
                    })
                    .catch(() => {})
                }
                data-testid="ship-book"
              >
                Book with{' '}
                {couriers.find((currentCourier) => currentCourier.id === pick)?.name || 'courier'}
              </Button>
            </div>
          </div>
        ))}
      {past.length > 0 && (
        <div className="stack" style={{ gap: 4 }}>
          <span className="muted">Earlier bookings</span>
          {past.map((item) => (
            <span key={item.id} className="muted" data-testid="ship-past">
              {item.courier_name} · {item.tracking_number} ·{' '}
              {item.rto_state === 'received'
                ? 'came back and was restocked'
                : SHIP_LABEL[item.status].toLowerCase()}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
