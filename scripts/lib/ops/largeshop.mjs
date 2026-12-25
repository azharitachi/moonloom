// Large-shop mode: is the product index built?
import { connect } from '../subscription-core.mjs';
import { isLargeShop } from '../envvars.mjs';
import { customerTarget } from './shared.mjs';

// ---- large-shop mode: is the product index built? -----------------------------------------------------------------
// Reads the store's own index state (api/storefront/services/catalog/indexStore.js). One small query; the product count is only taken while the index is being built.
export async function indexStatus(rec) {
  const on = isLargeShop(rec.slug);
  if (!on) return { on: false, state: 'off' };
  const conn = await connect(customerTarget(rec));
  try {
    let result = null;
    try {
      result =
        (
          await conn.rows(
            `SELECT (SELECT ready FROM product_index_state WHERE id = 1) AS ready,
                    (SELECT built_version FROM product_index_state WHERE id = 1) AS bv,
                    (SELECT built_at FROM product_index_state WHERE id = 1) AS at,
                    (SELECT total_all FROM product_index_state WHERE id = 1) AS total,
                    (SELECT n FROM store_version WHERE id = 1) AS n`,
          )
        )[0] || null;
    } catch {
      result = null; // the tables are made by the store itself the first time it builds the index
    }
    if (result && Number(result.ready))
      return {
        on: true,
        state: Number(result.bv) === Number(result.n) ? 'ready' : 'updating',
        products: Number(result.total) || 0,
        builtAt: result.at || '',
      };
    let indexed = 0;
    try {
      indexed = Number((await conn.rows('SELECT COUNT(*) AS n FROM product_index'))[0]?.n || 0);
    } catch {
      /* not made yet */
    }
    return { on: true, state: indexed ? 'building' : 'waiting', indexed };
  } finally {
    await conn.close();
  }
}

// Asks the live shop for one listing, which makes it start building (or refreshing) its index straight away instead of
// waiting for the 5-minute scheduled job. Best effort.
export async function nudgeIndex(rec) {
  const base = String(rec.url || '').replace(/\/+$/, '');
  if (!/^https:\/\//.test(base)) return false;
  try {
    const object = { origin: base };
    const data = await (
      await fetch(`${base}/api/app-token`, {
        method: 'POST',
        headers: object,
        signal: AbortSignal.timeout(8000),
      })
    ).json();
    await fetch(`${base}/api/products?limit=1`, {
      headers: { ...object, 'x-app-token': data.token || '' },
      signal: AbortSignal.timeout(15000),
    });
    return true;
  } catch {
    return false;
  }
}
