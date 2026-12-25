// The database connection for Cloudflare D1 (the default). Gives the same small set of calls as the Postgres one: first, all, run, batch.
export function createD1(d1) {
  const stmt = (sql, params = []) => d1.prepare(sql).bind(...params);

  return {
    driver: 'd1',
    async all(sql, params) {
      const res = await stmt(sql, params).all();
      return res.results || [];
    },
    async first(sql, params) {
      return (await stmt(sql, params).first()) || null;
    },
    async run(sql, params) {
      const res = await stmt(sql, params).run();
      return { changes: res.meta?.changes ?? 0 };
    },
    // list = [[sql, params], ...] executed atomically
    async batch(list) {
      if (list.length) await d1.batch(list.map(([sql, params]) => stmt(sql, params)));
    },
  };
}
