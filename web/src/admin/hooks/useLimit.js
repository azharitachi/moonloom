import { useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';

// How much of the plan a kind of thing ('products' | 'categories' | 'promotions') has used.
// Pass the current count (e.g. the list total) so the numbers refresh after adding or deleting.
// The request waits a moment, so a count that settles after the list loads still costs only one call.
export function useLimit(kind, count) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let live = true;
    const currentSetTimeout = setTimeout(() => {
      adminApi
        .limits()
        .then((payload) => live && setData(payload))
        .catch(() => {});
    }, 150);
    return () => {
      live = false;
      clearTimeout(currentSetTimeout);
    };
  }, [count]);
  const currentLimit = data?.limits?.[kind];
  const limit = currentLimit?.limit || 0;
  const used = currentLimit?.used ?? 0;
  return {
    limit,
    used,
    full: limit > 0 && used >= limit,
    near: limit > 0 && used < limit && used >= limit * 0.9,
  };
}
