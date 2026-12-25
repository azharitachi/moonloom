// Repositories write portable SQL with "?" placeholders (D1 style).
// Postgres needs $1, $2, ... so we convert at the adapter boundary.
export function toPgPlaceholders(sql) {
  let count = 0;
  return sql.replace(/\?/g, () => `$${++count}`);
}
