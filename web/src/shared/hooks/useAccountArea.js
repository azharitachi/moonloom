import { useLayoutEffect } from 'react';
import { enterAccount, leaveAccount } from '../lib/theme.js';

// The shopper's account area: the admin's look, in the store's colours and fonts (see lib/theme.js).
export function useAccountArea() {
  useLayoutEffect(() => {
    enterAccount();
    return leaveAccount;
  }, []);
}
