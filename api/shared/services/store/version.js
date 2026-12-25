// The store's data version: a counter that goes up after every change made through the API.
// Read together with the subscription row, so the check costs no extra database round trip.
export const readGate = (db) =>
  db.first(
    `SELECT s.*, (SELECT n FROM store_version WHERE id = 1) AS data_version
     FROM (SELECT 1 AS one) o LEFT JOIN subscription s ON s.id = 1`,
  );

export const bumpVersion = (db) =>
  db.run('UPDATE store_version SET n = n + 1 WHERE id = 1').catch(() => {}); // an old database without the table keeps working
