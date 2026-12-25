const STEPS = ['pending', 'confirmed', 'shipped', 'delivered'];
const LABEL = {
  pending: 'Placed',
  confirmed: 'Confirmed',
  shipped: 'Shipped',
  delivered: 'Delivered',
};

// 4-step tracker for a customer's order. Cancelled orders show a single note instead.
const PICKUP = { shipped: 'Ready for pickup', delivered: 'Collected' };
export default function OrderProgress({ status, pickup }) {
  if (status === 'returned') return <p className="muted oprog-cancel">This order was returned.</p>;
  if (status === 'cancelled')
    return <p className="muted oprog-cancel">This order was cancelled.</p>;
  const at = STEPS.indexOf(status);
  return (
    <ol className="oprog" aria-label="Order progress">
      {STEPS.map((step, index) => (
        <li key={step} className={index <= at ? 'done' : ''}>
          <span className="oprog-dot" />
          {pickup ? PICKUP[step] || LABEL[step] : LABEL[step]}
        </li>
      ))}
    </ol>
  );
}
