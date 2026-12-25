// [label, badge class] for a return's status
export const RETURN_STATUS = {
  requested: ['Return requested', 'pending'],
  approved: ['Return approved', 'confirmed'],
  rejected: ['Return refused', 'cancelled'],
  received: ['Return received', 'delivered'],
};

// How many of an order line can still be put in a return (refused returns do not count).
export const leftToReturn = (order, line) =>
  line.qty -
  (order.returns || [])
    .filter((currentReturn) => currentReturn.status !== 'rejected')
    .flatMap((currentReturn) => currentReturn.items)
    .filter((item) => item.item_id === line.id)
    .reduce((total, item) => total + item.qty, 0);
