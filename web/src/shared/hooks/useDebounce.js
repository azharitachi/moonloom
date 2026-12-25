import { useEffect, useState } from 'react';

export function useDebounce(value, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const currentSetTimeout = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(currentSetTimeout);
  }, [value, delay]);
  return debounced;
}
