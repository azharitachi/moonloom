// Everything the operator can do to a customer's store, in one place. Used by the Console (console/server/index.mjs), the guided
// menu and commands (scripts/customer.mjs) and the older scripts. Each function takes a log(line) callback so progress can be
// shown live, and throws UserError for problems the operator can fix. Nothing here prints or exits by itself.
// This file only lists what the other files in this folder offer, so callers import from one place.
export { presets, customerTarget } from './shared.mjs';
export { status } from './inspect.mjs';
export {
  changeLimits,
  changeBranches,
  taxChoices,
  taxFrom,
  changeTax,
  changeFbr,
  changePos,
  changeTeam,
  changeWarehouses,
  changeRx,
  changeRestaurant,
  changeAppointments,
  openAsAdmin,
  changeSlots,
  changeWhatsapp,
  changeInbox,
  changeIntegrations,
  history,
} from './features.mjs';
export { changeSubscription, migrate, resetAdminPassword } from './changes.mjs';
export { deploy, rollback } from './publish.mjs';
export { onboard } from './onboard.mjs';
export { setupCheck, connectCloudflare } from './checks.mjs';
export { envView, changeEnv } from './settings.mjs';
export { checkNeonSettings } from './database.mjs';
export { checkDomainSettings, setupAddress } from './domains.mjs';
export {
  checkOwnDomain,
  emailSteps,
  instructions as ownDomainSteps,
  removeOwnDomain,
  requestOwnDomain,
} from './ownDomain.mjs';
export { recopyMedia, goLive } from './golive.mjs';
export { deletePlan, deleteStore } from './remove.mjs';
export { setupImages } from './images.mjs';
export { indexStatus, nudgeIndex } from './largeshop.mjs';
export * as caches from './caches.mjs';
export { findCustomer, listCustomers } from './checks.mjs';
export {
  marketing,
  marketingFinished,
  marketingPaid,
  syncMarketingPaid,
  marketingStarted,
  sendMarketingInvoice,
} from './marketing.mjs';
