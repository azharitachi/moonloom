import { useEffect, useRef, useState } from 'react';
import { watchLoading } from '../../api/client.js';

// A thin bar across the top that moves while anything is loading. It waits a moment before showing, so quick requests do not flash it.
export default function TopProgress() {
  const [pct, setPct] = useState(0);
  const [on, setOn] = useState(false);
  const timers = useRef({});

  useEffect(() => {
    const { current } = timers;
    const stop = () => {
      clearTimeout(current.start);
      clearInterval(current.trickle);
      clearTimeout(current.hide);
    };
    const off = watchLoading((number) => {
      if (number > 0) {
        if (current.busy) return;
        current.busy = true;
        stop();
        current.start = setTimeout(() => {
          setOn(true);
          setPct(12);
          current.trickle = setInterval(
            () => setPct((previousPct) => previousPct + (92 - previousPct) * 0.12),
            250,
          );
        }, 120);
      } else if (current.busy) {
        current.busy = false;
        stop();
        setPct((previousPct) => (previousPct ? 100 : 0));
        current.hide = setTimeout(() => {
          setOn(false);
          setPct(0);
        }, 280);
      }
    });
    return () => {
      off();
      stop();
    };
  }, []);

  return (
    <div className={`top-progress${on ? ' on' : ''}`} aria-hidden="true" data-testid="top-progress">
      <div style={{ width: `${pct}%` }} />
    </div>
  );
}
