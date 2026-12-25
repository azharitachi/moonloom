// Pickup orders reuse the same statuses, with wording that fits collecting from a branch.
const PICKUP_LABEL = { shipped: 'ready for pickup', delivered: 'collected' };
export default function StatusBadge({ status, pickup }) {
  return (
    <span className={`badge badge-${status}`}>
      {pickup ? PICKUP_LABEL[status] || status : status}
    </span>
  );
}
