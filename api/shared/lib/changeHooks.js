// Lets shared code announce "the shop's data changed" without knowing who listens.
// The storefront registers its listener once, in api/index.js.
const listeners = [];

export function onShopChange(listener) {
  listeners.push(listener);
}

export function announceShopChange(db) {
  listeners.forEach((listener) => listener(db));
}
