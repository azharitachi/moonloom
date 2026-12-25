import { useEffect, useState } from 'react';
import { accountApi } from '../api/accountApi.js';
import { useAuth } from '../../shared/context/AuthContext.jsx';
import { useSite } from '../../shared/hooks/useSettings.js';

const KEY = 'ml_view';

// Which listing design to use: the shopper's own choice, else their saved account preference,
// else the store's default (set by the admin / template).
export function useListView() {
  const { listing } = useSite();
  const { user } = useAuth();
  const [pick, setPick] = useState(() => {
    try {
      return localStorage.getItem(KEY) || '';
    } catch {
      return '';
    }
  });
  const [saved, setSaved] = useState('');

  useEffect(() => {
    if (!user || pick) return;
    accountApi
      .get()
      .then((result) => setSaved(result.prefs.default_view || ''))
      .catch(() => {});
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const choice = pick || saved;
  const visual = listing.style === 'list' ? 'grid' : listing.style; // the non-list design
  const style = choice === 'list' ? 'list' : choice === 'grid' ? 'grid' : listing.style;
  const choose = (value) => {
    setPick(value);
    try {
      localStorage.setItem(KEY, value);
    } catch {
      /* ignore */
    }
  };
  return { style, isList: style === 'list', visual, choose, switcher: listing.switcher };
}
