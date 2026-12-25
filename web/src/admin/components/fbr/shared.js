// Words, colours and the lookup hook that the FBR screens share.
import { useEffect, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';

export const TONE = { posted: 'ok', pending: 'warn', sending: 'warn', rejected: 'danger' };

export const WORD = {
  posted: 'Sent',
  pending: 'Waiting',
  sending: 'Sending',
  rejected: 'Rejected',
};

export const MODE_WORD = {
  mock: 'Practice (nothing leaves the store)',
  sandbox: 'FBR sandbox',
  production: 'FBR live',
};

// lists from FBR (or the built-in ones) as Select options
export function useList(name, params) {
  const [items, setItems] = useState([]);
  const key = JSON.stringify(params || {});
  useEffect(() => {
    adminApi.fbr
      .reference(name, params)
      .then((result) => setItems(result.items || []))
      .catch(() => setItems([]));
  }, [name, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return items;
}
