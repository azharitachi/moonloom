import { useSyncExternalStore } from 'react';

// Branch stores only: how the shopper wants to receive the order. Read by the cart totals (delivery fee) and the checkout.
// { method: 'delivery'|'pickup', lat, lng, branchId, fee: branch delivery fee (null = the shop's usual fee), ready: a branch was found }
const KEY = 'ml_loc';
function saved() {
  try {
    const parse = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (parse && Number.isFinite(parse.lat) && Number.isFinite(parse.lng)) return parse;
  } catch {
    /* private mode */
  }
  return null;
}
const loc = saved();
let state = {
  method: 'delivery',
  lat: loc?.lat ?? null,
  lng: loc?.lng ?? null,
  branchId: '',
  fee: null,
  ready: false,
  branch: null,
};
const subs = new Set();

export function setFulfilment(patch) {
  state = { ...state, ...patch };
  if ('lat' in patch || 'lng' in patch) {
    try {
      state.lat != null
        ? localStorage.setItem(KEY, JSON.stringify({ lat: state.lat, lng: state.lng }))
        : localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }
  subs.forEach((sub) => sub());
}
export const getFulfilment = () => state;
export const useFulfilment = () =>
  useSyncExternalStore(
    (item) => {
      subs.add(item);
      return () => subs.delete(item);
    },
    () => state,
  );
