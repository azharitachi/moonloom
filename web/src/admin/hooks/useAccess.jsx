import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { adminApi } from '../api/adminApi.js';

// What the signed-in person may do in the admin: the owner may do everything, a staff member only what was ticked for them.
// This only decides what is shown; the server checks every request again.
const Access = createContext({ ready: false, owner: false, team: false, can: () => false });

export function AccessProvider({ children }) {
  const [state, setState] = useState(null);
  useEffect(() => {
    let live = true;
    adminApi
      .access()
      .then((result) => live && setState(result))
      .catch(() => live && setState({ owner: false, team: false, permissions: [] }));
    return () => {
      live = false;
    };
  }, []);
  const value = useMemo(() => {
    const have = new Set(state?.permissions || []);
    return {
      ready: !!state,
      owner: !!state?.owner,
      team: !!state?.team,
      can: (permission) => !!state?.owner || have.has(permission),
    };
  }, [state]);
  return <Access.Provider value={value}>{children}</Access.Provider>;
}

export const useAccess = () => useContext(Access);
