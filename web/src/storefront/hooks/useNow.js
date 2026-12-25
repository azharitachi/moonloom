import { useEffect, useState } from 'react';

// Re-renders every minute so countdowns stay fresh.
export function useNow(everyMs = 60000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const currentSetInterval = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(currentSetInterval);
  }, [everyMs]);
  return now;
}
