import { useEffect, useState } from 'react';
import { appointmentsApi } from '../../shared/api/appointmentsApi.js';
import { useSettings } from '../../shared/hooks/useSettings.js';

// The services a store lets people book (by product id), fetched once. Empty while the store takes no appointments.
let cached = null;
export function useBookable() {
  const { appointments } = useSettings();
  const [info, setInfo] = useState(cached);
  useEffect(() => {
    if (!appointments || cached) return;
    appointmentsApi
      .info()
      .then((out) => {
        cached = out;
        setInfo(out);
      })
      .catch(() => {});
  }, [appointments]);
  return {
    word: info?.providerWord || 'Stylist',
    cancelHours: info?.cancelHours ?? 4,
    services: appointments ? info?.services || [] : [],
  };
}
