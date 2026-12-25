import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

// Keeps the selected tab in the address (?tab=setup) so a refresh, the back button and a shared link
// all land on the same tab. The first tab is the default and leaves the address clean.
export default function useTabParam(allowed, key = 'tab') {
  const [params, setParams] = useSearchParams();
  const raw = params.get(key);
  const tab = allowed && allowed.includes(raw) ? raw : allowed ? allowed[0] : raw;
  const setTab = useCallback(
    (next) => {
      setParams(
        (prev) => {
          const currentParams = new URLSearchParams(prev);
          if (!allowed || next === allowed[0]) currentParams.delete(key);
          else currentParams.set(key, next);
          return currentParams;
        },
        { replace: false },
      );
    },
    [allowed, key, setParams],
  );
  return [tab, setTab];
}
