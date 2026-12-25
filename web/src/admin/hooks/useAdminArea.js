import { useLayoutEffect } from 'react';
import { enterAdmin, leaveAdmin } from '../../shared/lib/theme.js';

// Marks the page as "admin" so the storefront theme is switched off (see lib/theme.js).
export function useAdminArea() {
  useLayoutEffect(() => {
    enterAdmin();
    return leaveAdmin;
  }, []);
}
