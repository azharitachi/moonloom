import React, { useEffect, useState } from 'react';
import { useTurn } from '../state/store.js';

export const go = (page) => {
  window.location.hash = `#/${page}`;
};

// Grey shapes shown while a page loads.
export function PageSkeleton() {
  const bar = (width, height) => (
    <span className="skel" style={{ display: 'block', width, height }} />
  );
  return (
    <div
      className="page-sk"
      role="status"
      aria-busy="true"
      aria-label="Loading"
      data-testid="page-loading"
    >
      {bar('220px', '26px')}
      {bar('45%', '12px')}
      <div className="page-sk-grid">
        {bar('100%', '92px')}
        {bar('100%', '92px')}
        {bar('100%', '92px')}
      </div>
      {bar('100%', '180px')}
    </div>
  );
}

// Load a page's data when it opens, and again whenever something was changed (`refresh()`) or `deps` change. The old data stays on
// screen while the new arrives.
export function usePage(loader, deps = []) {
  const turn = useTurn();
  const [state, setState] = useState({ data: undefined, error: null });
  useEffect(() => {
    let live = true;
    loader().then(
      (data) => live && setState({ data, error: null }),
      (error) => live && setState((was) => ({ ...was, error })),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, ...deps]);
  return state;
}

// What to show while a page has no data yet: its error, or the grey skeleton. Returns null when the page can draw.
export function pending({ data, error }) {
  if (error && data === undefined) return <div className="notice bad">{error.message}</div>;
  return data === undefined ? <PageSkeleton /> : null;
}
