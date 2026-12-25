// How a parcel state looks in the admin and for the shopper.
export const SHIP_LABEL = {
  booked: 'Booked',
  picked_up: 'Picked up',
  in_transit: 'On the way',
  out_for_delivery: 'Out for delivery',
  delivery_failed: 'Delivery failed',
  delivered: 'Delivered',
  returning: 'Coming back',
  returned: 'Returned',
  cancelled: 'Cancelled',
};
export const SHIP_TONE = {
  booked: 'info',
  picked_up: 'info',
  in_transit: 'info',
  out_for_delivery: 'info',
  delivery_failed: 'warn',
  delivered: 'ok',
  returning: 'danger',
  returned: 'danger',
  cancelled: 'neutral',
};
export const RTO_LABEL = {
  coming_back: 'Coming back to you',
  back_at_courier: 'Returned. Waiting for you to receive it',
  received: 'Received back',
};
// the steps the practice courier can be moved through by hand
export const PRACTICE_STEPS = [
  ['Picked up', 'Picked up'],
  ['In transit', 'On the way'],
  ['Out for delivery', 'Out for delivery'],
  ['Delivered', 'Delivered'],
  ['Delivery attempt failed: customer not available', 'Delivery failed'],
  ['Return in process', 'Start return'],
  ['Returned to shipper', 'Returned to shop'],
];
export const PAY_LABEL = {
  paid: 'Paid',
  cod: 'Pay on delivery',
  unpaid: 'Not paid',
  proof_sent: 'Receipt to check',
  proof_rejected: 'Receipt refused',
  online_pending: 'Waiting for JazzCash',
};
export const PAY_TONE = {
  paid: 'ok',
  cod: 'neutral',
  unpaid: 'warn',
  proof_sent: 'info',
  proof_rejected: 'danger',
  online_pending: 'warn',
};
