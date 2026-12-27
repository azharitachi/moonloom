import { useSyncExternalStore } from 'react';
import { getSettings, subscribeSettings } from '../lib/siteStore.js';

// Store settings and the admin-configured look. The look is loaded before the first render; the shop's switches (branches, tax,
// loyalty, prescriptions) and the staff switches (till, warehouses, FBR) arrive a moment later, and screens re-draw when they do.
export const useSettings = () => useSyncExternalStore(subscribeSettings, getSettings);
// The store's switches in one object (what the admin menus use to hide what a store does not have).
export const useFeatures = () => {
  const currentUseSettings = useSettings();
  return {
    branches: currentUseSettings.branches,
    slots: !!currentUseSettings.slots,
    slotsLive: !!currentUseSettings.slotsLive,
    whatsapp: !!currentUseSettings.waUpdates,
    restaurant: !!currentUseSettings.restaurant,
    appointments: !!currentUseSettings.appointments,
    pos: currentUseSettings.pos,
    rx: currentUseSettings.rx,
    inbox: !!currentUseSettings.inbox,
    warehouses: currentUseSettings.warehouses,
    stock: !!currentUseSettings.stock,
    fbr: currentUseSettings.fbr,
    tax: !!currentUseSettings.tax,
    authority: !!currentUseSettings.authority,
    couriers: !!currentUseSettings.integrations?.couriers,
    payments: !!currentUseSettings.integrations?.payments,
  };
};
export const useSite = () => useSettings().site;
