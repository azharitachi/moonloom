import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { ordersApi } from '../../../shared/api/ordersApi.js';
import { useCart } from '../../context/CartContext.jsx';
import { setFulfilment, useFulfilment } from '../../lib/fulfilmentStore.js';
import { formatPrice } from '../../../shared/lib/format.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';

const LocationPicker = lazy(() => import('../../../shared/components/checkout/LocationPicker.jsx'));

// Branch stores: delivery (we pick the nearest branch that has everything) or pickup (shopper picks the branch).
// Reports what it decided through the fulfilment store; `onBranches` hands the list to the checkout form.
export default function FulfilmentChoice({ onBranches }) {
  const { items } = useCart();
  const currentUseFulfilment = useFulfilment();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [map, setMap] = useState(false);
  const key = items.map((item) => `${item.variantId}:${item.qty}`).join(',');

  useEffect(() => {
    let live = true;
    setBusy(true);
    const currentSetTimeout = setTimeout(() => {
      ordersApi
        .branchOptions(
          items.map((item) => ({ variantId: item.variantId, qty: item.qty })),
          currentUseFulfilment.lat,
          currentUseFulfilment.lng,
        )
        .then((payload) => {
          if (live) {
            setData(payload);
            setErr('');
          }
        })
        .catch((error) => live && setErr(error.message))
        .finally(() => live && setBusy(false));
    }, 250);
    return () => {
      live = false;
      clearTimeout(currentSetTimeout);
    };
  }, [key, currentUseFulfilment.lat, currentUseFulfilment.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // keep the store (fee, chosen branch) in step with what the server would decide
  useEffect(() => {
    if (!data) return;
    onBranches?.(data.branches);
    if (currentUseFulfilment.method === 'delivery') {
      const { delivery } = data;
      setFulfilment({
        ready: !!delivery,
        fee: delivery ? delivery.fee : null,
        branch: delivery ? data.branches.find((branch) => branch.id === delivery.branch_id) : null,
      });
    } else {
      const value = data.branches.find(
        (branch) => branch.id === currentUseFulfilment.branchId && branch.can_pickup,
      );
      setFulfilment({
        ready: !!value,
        fee: null,
        branch: value || null,
        ...(value || !currentUseFulfilment.branchId ? {} : { branchId: '' }),
      });
    }
  }, [data, currentUseFulfilment.method, currentUseFulfilment.branchId]); // eslint-disable-line react-hooks/exhaustive-deps

  const locate = () => {
    if (!navigator.geolocation) {
      setErr('Your browser cannot share its location. Drop a pin on the map instead.');
      setMap(true);
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (item) => {
        setErr('');
        setFulfilment({
          lat: +item.coords.latitude.toFixed(6),
          lng: +item.coords.longitude.toFixed(6),
        });
      },
      () => {
        setBusy(false);
        setErr('We could not get your location. Drop a pin on the map instead.');
        setMap(true);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const list = useMemo(() => data?.branches || [], [data]);
  const pickups = useMemo(() => list.filter((item) => item.pickup), [list]);

  return (
    <section className="card stack fulfil">
      <h2 className="card-title" style={{ marginBottom: 0 }}>
        How do you want it?
      </h2>
      <Segmented
        value={currentUseFulfilment.method}
        onChange={(method) => setFulfilment({ method })}
        options={[
          { value: 'delivery', label: 'Delivery' },
          { value: 'pickup', label: 'Pickup from a branch' },
        ]}
      />
      {err && (
        <p className="error-box" role="alert">
          {err}
        </p>
      )}

      {currentUseFulfilment.method === 'delivery' ? (
        <>
          <p className="muted">
            We send your order from the nearest branch that has everything in your cart.
          </p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Button
              type="button"
              variant="soft"
              onClick={locate}
              loading={busy && currentUseFulfilment.lat == null}
            >
              Use my location
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setMap((previousMap) => !previousMap)}
            >
              {map ? 'Hide map' : 'Choose on map'}
            </Button>
            {currentUseFulfilment.lat != null && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setFulfilment({ lat: null, lng: null })}
              >
                Clear
              </Button>
            )}
          </div>
          {map && (
            <Suspense fallback={<p className="muted">Loading map…</p>}>
              <LocationPicker
                lat={currentUseFulfilment.lat}
                lng={currentUseFulfilment.lng}
                onChange={(lat, lng) => setFulfilment({ lat, lng })}
                marks={list}
              />
            </Suspense>
          )}
          {data?.delivery ? (
            <p className="success-box">
              Delivered from <strong>{data.delivery.name}</strong> · {data.delivery.distance_km} km
              away ·{' '}
              {data.delivery.fee === 0
                ? 'free delivery'
                : data.delivery.fee != null
                  ? `delivery ${formatPrice(data.delivery.fee)}`
                  : 'standard delivery fee'}
            </p>
          ) : (
            data && (
              <p className="muted" role="status">
                {data.delivery_reason}
              </p>
            )
          )}
        </>
      ) : (
        <>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Button
              type="button"
              variant="soft"
              onClick={locate}
              loading={busy && currentUseFulfilment.lat == null}
            >
              Sort by distance
            </Button>
          </div>
          {!pickups.length && data && <p className="muted">No branch offers pickup right now.</p>}
          <div className="stack" style={{ gap: 8 }}>
            {pickups.map((pickup) => (
              <label
                key={pickup.id}
                className={`paycard${currentUseFulfilment.branchId === pickup.id ? ' on' : ''}${pickup.can_pickup ? '' : ' off'}`}
              >
                <input
                  type="radio"
                  name="branch"
                  disabled={!pickup.can_pickup}
                  checked={currentUseFulfilment.branchId === pickup.id}
                  onChange={() => setFulfilment({ branchId: pickup.id })}
                />
                <span>
                  <strong>{pickup.name}</strong>
                  {pickup.distance_km != null && (
                    <span className="muted"> · {pickup.distance_km} km</span>
                  )}
                  <br />
                  <span className="muted">
                    {pickup.address}
                    {pickup.city ? `, ${pickup.city}` : ''}
                    {pickup.hours ? ` · ${pickup.hours}` : ''}
                    {pickup.phone ? ` · ${pickup.phone}` : ''}
                  </span>
                  {!pickup.can_pickup && (
                    <>
                      <br />
                      <span className="warn-text">
                        Does not have everything in your cart right now
                      </span>
                    </>
                  )}
                </span>
              </label>
            ))}
          </div>
          {!currentUseFulfilment.branchId && pickups.some((pickup) => pickup.can_pickup) && (
            <p className="muted">Choose the branch where you will collect your order.</p>
          )}
        </>
      )}
    </section>
  );
}
