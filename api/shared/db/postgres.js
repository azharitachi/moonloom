// The database connection for Postgres/Neon, with the same calls as the D1 one so the rest of the code does not care which is used.
import { neon } from '@neondatabase/serverless';
import { toPgPlaceholders } from './placeholders.js';

export function createPostgres(url) {
  const sql = neon(url);
  const query = (text, params = []) => sql.query(toPgPlaceholders(text), params);

  return {
    driver: 'postgres',
    all: (text, params) => query(text, params),
    async first(text, params) {
      const rows = await query(text, params);
      return rows[0] || null;
    },
    async run(text, params = []) {
      const res = await sql.query(toPgPlaceholders(text), params, { fullResults: true });
      return { changes: res.rowCount ?? 0 };
    },
    // list = [[sql, params], ...] executed in one transaction
    async batch(list) {
      if (!list.length) return;
      await sql.transaction((txn) =>
        list.map(([text, params]) => txn.query(toPgPlaceholders(text), params || [])),
      );
    },
  };
}
