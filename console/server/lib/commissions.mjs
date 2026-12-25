// Who gets what of the commission, for one month.
// The commission is a % of what the store paid the company in the month (its paid invoices). The company's own cost of running the store comes off first; what is left is
// shared: the introducer (the sales partner or admin who brought the store in) gets the share written in the contract,
// and the company keeps the rest. If the commission does not cover the cost, nobody is paid and the company bears the gap.
const round = (amount) => Math.round(amount * 100) / 100;

// "2026-12" -> the first day of that month and of the next. Without a valid month: the current one.
export function monthRange(month, now = new Date()) {
  const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''));
  const key = valid ? String(month) : now.toISOString().slice(0, 7);
  const [year, number] = key.split('-').map(Number);
  const next = number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
  return { month: key, from: `${key}-01`, to: `${next}-01` };
}

// Is the contract running at any time in the month? (It starts on its start date and ends when it ends or is ended.)
export function runsIn(contract, { from, to }) {
  const terms = contract.terms;
  if (!terms) return false;
  const stop = (contract.endedAt || '').slice(0, 10) || terms.endDate || '';
  return terms.startDate < to && (!stop || stop >= from);
}

// What one store paid the company in a month: its invoices marked paid, by the day the payment was received.
export function receivedIn(invoices, slug, { from, to }) {
  const paid = invoices.filter((invoice) => {
    const day = String(invoice.paid?.at || '').slice(0, 10);
    return invoice.slug === slug && invoice.status === 'paid' && day >= from && day < to;
  });
  return { payments: paid.length, received: round(paid.reduce((sum, inv) => sum + inv.total, 0)) };
}

// The sums for one store in one month. `taken` is what the store paid the company (payments, received).
export function split(terms, introducer, taken) {
  const { received } = taken;
  const commission = round((received * (terms.commission || 0)) / 100);
  const cost = terms.cost || 0;
  const net = Math.max(0, round(commission - cost));
  const shared = introducer.kind === 'company' ? 0 : terms.share || 0; // nobody to share with when the company brought it in
  const paid = round((net * shared) / 100);
  return {
    payments: taken.payments,
    received,
    rate: terms.commission || 0,
    commission,
    cost,
    net,
    share: shared,
    paid,
    company: round(net - paid),
    gap: Math.max(0, round(cost - commission)), // the cost the commission did not cover
  };
}

// The statement of a month: every store's row, and what each person gets in total.
export function statement(rows, name = (email) => email) {
  const total = (key) => round(rows.reduce((sum, row) => sum + (row[key] || 0), 0));
  const people = new Map();
  for (const row of rows) {
    if (!row.paid && row.brought.kind === 'company') continue;
    const key = row.brought.email;
    const entry = people.get(key) || {
      email: key,
      name: name(key),
      kind: row.brought.kind,
      stores: 0,
      amount: 0,
    };
    entry.stores += 1;
    entry.amount = round(entry.amount + row.paid);
    people.set(key, entry);
  }
  return {
    received: total('received'),
    commission: total('commission'),
    cost: total('cost'),
    net: total('net'),
    paid: total('paid'),
    company: total('company'),
    gap: total('gap'),
    people: [...people.values()].sort((left, right) => right.amount - left.amount),
  };
}
