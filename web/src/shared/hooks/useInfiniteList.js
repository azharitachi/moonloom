import { useCallback, useEffect, useRef, useState } from 'react';

// Pages through a list API: fetchPage(page) -> { items, total, ...extra }.
// Restarts from page 1 whenever `deps` change. `first` is the page-1 response (facets etc.).
export function useInfiniteList(fetchPage, deps = []) {
  const [state, setState] = useState({
    items: [],
    total: 0,
    first: null,
    page: 0,
    loading: true,
    more: false,
    error: null,
  });
  const run = useRef(0);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = ++run.current;
    setState({
      items: [],
      total: 0,
      first: null,
      page: 0,
      loading: true,
      more: false,
      error: null,
    });
    fetchRef
      .current(1)
      .then(
        (result) =>
          id === run.current &&
          setState({
            items: result.items,
            total: result.total,
            first: result,
            page: 1,
            loading: false,
            more: result.items.length < result.total,
            error: null,
          }),
      )
      .catch(
        (error) =>
          id === run.current &&
          setState((previousState) => ({ ...previousState, loading: false, error: error.message })),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const loadMore = useCallback(() => {
    const id = run.current;
    setState((previousState) => {
      if (previousState.loading || !previousState.more) return previousState;
      fetchRef
        .current(previousState.page + 1)
        .then(
          (result) =>
            id === run.current &&
            setState((currentPreviousState) => {
              const items = [...currentPreviousState.items, ...result.items];
              return {
                ...currentPreviousState,
                items,
                total: result.total,
                page: previousState.page + 1,
                loading: false,
                more: result.items.length > 0 && items.length < result.total,
              };
            }),
        )
        .catch(
          (error) =>
            id === run.current &&
            setState((currentPreviousState) => ({
              ...currentPreviousState,
              loading: false,
              more: false,
              error: error.message,
            })),
        );
      return { ...previousState, loading: true };
    });
  }, []);

  return { ...state, loadMore, reload: () => setTick((previousTick) => previousTick + 1) };
}
