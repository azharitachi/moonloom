// What Cloudflare has charged this account since the Console was set up.
// Uses Cloudflare's "billable usage" API (GET /accounts/{id}/billing/usage/paygo, beta: only some self-serve accounts have it, and the
// access token needs Billing Read). Not tested against a live account: when Cloudflare refuses, the Console says so and links to the
// dashboard's Billing page, which is always right.
export const monthsBetween = (fromIso, now = new Date()) => {
  const out = [];
  const date = new Date(Date.UTC(+fromIso.slice(0, 4), +fromIso.slice(5, 7) - 1, 1));
  while (date <= now && out.length < 60) {
    const start = date.toISOString().slice(0, 10);
    date.setUTCMonth(date.getUTCMonth() + 1);
    out.push({ month: start.slice(0, 7), from: start, to: date.toISOString().slice(0, 10) });
  }
  return out;
};
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
// rows from the API (any month) -> totals. Field names follow Cloudflare's FOCUS-style records.
export function summarize(rowsByMonth) {
  const byService = new Map();
  const months = [];
  let currency = '';
  let total = 0;
  for (const { month, rows } of rowsByMonth) {
    let sum = 0;
    for (const row of rows || []) {
      const cost = num(row.BilledCost ?? row.ContractedCost ?? row.EffectiveCost);
      currency ||= row.BillingCurrency || '';
      sum += cost;
      const name = row.ServiceName || row.ChargeDescription || 'Other';
      byService.set(name, (byService.get(name) || 0) + cost);
    }
    months.push({ month, cost: round(sum) });
    total += sum;
  }
  return {
    currency: currency || 'USD',
    total: round(total),
    months,
    services: [...byService.entries()]
      .map(([name, cost]) => ({ name, cost: round(cost) }))
      .filter((item) => item.cost > 0)
      .sort((left, right) => right.cost - left.cost),
  };
}
const round = (number) => Math.round(number * 100) / 100;

export async function fetchCosts({ token, account, since, now = new Date(), fetchFn = fetch }) {
  if (!token || !account)
    return {
      available: false,
      reason: 'Connect Cloudflare first (Setup), with the account ID filled in.',
    };
  const rowsByMonth = [];
  for (const item of monthsBetween(since, now)) {
    const url = `https://api.cloudflare.com/client/v4/accounts/${account}/billing/usage/paygo?from=${item.from}&to=${item.to}`;
    const res = await fetchFn(url, { headers: { authorization: `Bearer ${token}` } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      const why = (data.errors?.[0]?.message || `HTTP ${res.status}`).slice(0, 160);
      return {
        available: false,
        reason:
          res.status === 401 || res.status === 403
            ? `Cloudflare did not allow it (${why}). Give the access token the "Billing: Read" permission, or the account may not have this beta feature.`
            : `Cloudflare could not give the usage (${why}). This feature is in beta and only some accounts have it.`,
      };
    }
    rowsByMonth.push({ month: item.month, rows: data.result || [] });
  }
  return { available: true, since, ...summarize(rowsByMonth) };
}
