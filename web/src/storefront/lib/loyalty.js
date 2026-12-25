// Loyalty arithmetic, the same rules the server applies (the server always has the last word).
export const worth = (result, points) =>
  Math.floor((points * result.redeem_value) / result.redeem_points);
export const earnFor = (rules, base) => (base > 0 ? Math.floor(base / rules.earn_spend) : 0);

// The most points that can go on a bill of `base` rupees.
export function maxUsable(rules, balance, base) {
  if (!rules || balance < rules.min_redeem || base <= 0) return 0;
  const rupees = Math.min(Math.floor((base * rules.max_pct) / 100), worth(rules, balance));
  if (rupees <= 0) return 0;
  const used = Math.min(Math.ceil((rupees * rules.redeem_points) / rules.redeem_value), balance);
  return used < rules.min_redeem ? 0 : used;
}

// Points typed in a box -> { points, discount } that fit the rules (or zero).
export function usable(result, balance, base, typed) {
  const want = Math.max(0, Math.floor(Number(typed) || 0));
  if (!want || !result) return { points: 0, discount: 0, error: '' };
  if (want > balance) return { points: 0, discount: 0, error: `You have ${balance} points` };
  if (want < result.min_redeem)
    return { points: 0, discount: 0, error: `Use at least ${result.min_redeem} points` };
  const discount = worth(result, want);
  const cap = Math.floor((base * result.max_pct) / 100);
  if (discount > cap)
    return {
      points: 0,
      discount: 0,
      error: `Points can pay up to ${result.max_pct}% of the bill (Rs. ${cap})`,
    };
  return {
    points: Math.ceil((discount * result.redeem_points) / result.redeem_value),
    discount,
    error: '',
  };
}
