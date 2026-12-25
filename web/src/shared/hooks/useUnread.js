import { useEffect, useState } from 'react';

// How many conversations have something new, asked again every minute while the page is open and visible.
// load: () => Promise<{ unread }>   enabled: false = do not ask (messages off, or nobody signed in)
export function useUnread(load, enabled, every = 60000) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) {
      setCount(0);
      return undefined;
    }
    let live = true;
    const ask = () => {
      if (document.visibilityState === 'hidden') return;
      load()
        .then((res) => live && setCount(res.unread || 0))
        .catch(() => {});
    };
    ask();
    const timer = setInterval(ask, every);
    window.addEventListener('moonloom:inbox', ask); // a conversation was opened or answered: count again now
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('moonloom:inbox', ask);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, every]);
  return count;
}
