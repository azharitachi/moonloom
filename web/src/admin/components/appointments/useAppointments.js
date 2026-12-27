import { useEffect, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';

// The store's appointment rules and today's date at the store (the date is where the shop is, not where the browser is).
export function useAppointmentsOverview() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    adminApi.appointments
      .overview()
      .then(setData)
      .catch((failure) => setError(failure.message));
  }, []);
  return { data, setData, error };
}

// What a person is called here: "Stylist", "Technician"… as the store chose.
export const wordOf = (config) => config?.providerWord || 'Stylist';
