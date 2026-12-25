// Small number helpers the report files share.
export const DAY = 86400000;
export const int = (number) => Math.round(Number(number) || 0);
export const sum = (rows, filters) =>
  rows.reduce((total, range) => total + (Number(filters(range)) || 0), 0);
export const pct = (value, other) => (other > 0 ? Math.round((value / other) * 1000) / 10 : null);
