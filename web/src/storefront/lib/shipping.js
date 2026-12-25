export function calcShipping(subtotal, settings) {
  return settings.freeShippingOver > 0 && subtotal >= settings.freeShippingOver
    ? 0
    : settings.shippingFee;
}
