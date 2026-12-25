// Provincial tax authority reporting for the till: the one door the rest of the app uses.
import { getStore, outlets } from '../../../shared/services/authority/config.js';
import { counts } from '../../../shared/services/authority/queue.js';

export * as config from '../../../shared/services/authority/config.js';
export * as queue from '../../../shared/services/authority/queue.js';
export {
  afterSale,
  afterRefund,
  flushDue,
  receiptInfo,
} from '../../../shared/services/authority/queue.js';
export { getStore, requireAuthority } from '../../../shared/services/authority/config.js';

// Everything the admin screen shows in one go. Saved credentials are never sent back, only whether they are set and their last four characters.
export async function overview(db, env) {
  const store = await getStore(db);
  if (!store.authority) return { available: false };
  const { authority } = store;
  const [outletList, stats] = await Promise.all([outlets(db, env), counts(db)]);
  return {
    available: true,
    enabled: store.enabled,
    mode: store.mode,
    mock_down: store.mock_down,
    pct_code: store.pct_code,
    authority: {
      province: authority.province,
      code: authority.code,
      short: authority.short,
      name: authority.name,
      secret_label: authority.secretLabel,
      needs_username: authority.needsUsername,
      needs_pct: authority.needsPct,
      pos_help: authority.posHelp,
      secret_help: authority.secretHelp,
      credits: authority.credits,
    },
    registration_no: store.tax.registrationNo,
    business_name: store.tax.businessName,
    outlets: outletList,
    stats,
  };
}
