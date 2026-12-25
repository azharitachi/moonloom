// FBR sales tax in the Excel import: the "FBR" sheet (business details and tax defaults), the "FBROutlets" sheet (POS ID per branch)
// and the hs_code / tax_rate / fbr_unit / sale_type columns on Products. Checked first, written with the same rules as Admin → FBR.
import {
  cleanProfile,
  getStore,
  saveBranch,
  saveDefaultBusiness,
  saveProductTax,
  saveSettings,
} from '../../../shared/services/fbr/config.js';
import { norm, str } from './cells.js';

const KEYS = {
  business_name: 'business_name',
  name: 'business_name',
  ntn: 'ntn',
  cnic: 'ntn',
  ntn_cnic: 'ntn',
  strn: 'strn',
  province: 'province',
  address: 'address',
  hs_code: 'hs_code',
  unit: 'uom',
  fbr_unit: 'uom',
  sale_type: 'sale_type',
  tax_rate: 'rate',
  rate: 'rate',
};

export async function planFbr(db, { rows, outlets, products, branches, errors, warnings }) {
  const taxed = products.filter((product) => product.tax);
  if (!rows && !outlets && !taxed.length) return null;
  const store = await getStore(db);
  if (!store.enabled) {
    warnings.push({
      sheet: 'FBR',
      message:
        'FBR details were skipped: FBR invoicing is not switched on for this store. Switch it on in the Console, then import again.',
    });
    return null;
  }
  const plan = { business: null, defaults: null, outlets: [], products: [] };
  if (rows) {
    const object = {};
    for (const row of rows) {
      const key =
        KEYS[norm(row.key).replace(/\s+/g, '_')] ||
        KEYS[
          String(row.key || '')
            .trim()
            .toLowerCase()
            .replace(/[\s/]+/g, '_')
        ];
      if (key) object[key] = str(row.value);
      else if (str(row.key))
        warnings.push({
          sheet: 'FBR',
          row: row.__row,
          message: `"${row.key}" is not a known FBR setting and was ignored.`,
        });
    }
    if (object.ntn || object.business_name || object.province || object.address) {
      try {
        plan.business = cleanProfile(object);
      } catch (error) {
        errors.push({ sheet: 'FBR', message: error.message });
      }
    }
    const target = {};
    for (const item of ['hs_code', 'uom', 'sale_type', 'rate'])
      if (object[item]) target[item] = object[item];
    if (Object.keys(target).length) plan.defaults = target;
  }
  for (const outlet of outlets || []) {
    const value = branches?.find((branch) => norm(branch.name) === norm(outlet.branch));
    if (!value) {
      errors.push({
        sheet: 'FBROutlets',
        row: outlet.__row,
        message: `Branch "${str(outlet.branch)}" was not found.`,
      });
      continue;
    }
    plan.outlets.push({ branch_id: value.id, pos_id: str(outlet.pos_id) });
  }
  for (const item of taxed) {
    if (item.tax.hs_code && !/^[0-9.]{4,20}$/.test(item.tax.hs_code))
      errors.push({
        sheet: 'Products',
        row: item.__row,
        message: `HS code "${item.tax.hs_code}" looks like 6109.1000.`,
      });
    else plan.products.push({ id: item.id, ...item.tax });
  }
  return plan;
}

export async function applyFbr(db, plan) {
  if (!plan) return;
  if (plan.business) await saveDefaultBusiness(db, plan.business);
  if (plan.defaults) await saveSettings(db, plan.defaults);
  for (const outlet of plan.outlets)
    await saveBranch(db, outlet.branch_id, { pos_id: outlet.pos_id, profile_id: null });
  for (const product of plan.products) await saveProductTax(db, product.id, product);
}
