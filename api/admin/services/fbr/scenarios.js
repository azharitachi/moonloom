// FBR's sandbox tests: before a production token is issued, at least one invoice of each scenario that fits the business must succeed.
// This sends one test invoice per scenario (never a real sale) and remembers which passed. HS codes must suit each sale type, so each
// scenario's HS code, unit, rate and sale type can be edited and the scenario run again.
import { badRequest, notFound } from '../../../shared/lib/http.js';
import { nowIso } from '../../../shared/lib/ids.js';
import { call, Unreachable, verdict } from '../../../shared/services/fbr/client.js';
import { getStore, listProfiles, tokenFor } from '../../../shared/services/fbr/config.js';
import { SALE_TYPES, SCENARIOS, money2 } from '../../../shared/services/fbr/rules.js';

const norm = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const DEFAULT_RATE = (saleType) => {
  const currentNorm = norm(saleType);
  if (currentNorm.includes('exempt')) return 'Exempt';
  if (currentNorm.includes('zero')) return '0%';
  if (currentNorm.includes('reduced')) return '10%';
  return '18%';
};

async function target(db, profileId) {
  const store = await getStore(db);
  const profiles = await listProfiles(db);
  const profile = profiles.find(
    (currentProfile) => currentProfile.id === (profileId || store.default_profile),
  );
  if (!profile) throw badRequest('Enter the business details first (NTN, province, address).');
  return { store, profile, isDefault: profile.id === store.default_profile };
}

export async function list(db, profileId) {
  const { store, profile } = await target(db, profileId);
  const rows = await db.all('SELECT * FROM fbr_scenarios WHERE profile_id = ?', [profile.id]);
  const by = new Map(rows.map((row) => [row.scenario_id, row]));
  return {
    profile_id: profile.id,
    mode: store.mode,
    items: SCENARIOS.map((scenario) => {
      const response = by.get(scenario.id) || {};
      return {
        id: scenario.id,
        name: scenario.name,
        buyer: scenario.buyer,
        retail: scenario.retail,
        sale_type: response.sale_type || scenario.sale_type,
        hs_code: response.hs_code || '',
        uom: response.uom || '',
        rate: response.rate || '',
        status: response.status || 'todo',
        invoice_number: response.invoice_number || null,
        error: response.error || null,
        at: response.at || null,
      };
    }),
  };
}
export async function save(db, profileId, id, body = {}) {
  const { profile } = await target(db, profileId);
  if (!SCENARIOS.some((scenario) => scenario.id === id)) throw notFound('Unknown scenario');
  const callback = (value, max) =>
    String(value ?? '')
      .trim()
      .slice(0, max) || null;
  await db.run(
    `INSERT INTO fbr_scenarios (profile_id, scenario_id, hs_code, uom, rate, sale_type, status) VALUES (?, ?, ?, ?, ?, ?, 'todo')
     ON CONFLICT (profile_id, scenario_id) DO UPDATE SET hs_code = excluded.hs_code, uom = excluded.uom, rate = excluded.rate, sale_type = excluded.sale_type`,
    [
      profile.id,
      id,
      callback(body.hs_code, 30),
      callback(body.uom, 80),
      callback(body.rate, 20),
      callback(body.sale_type, 120),
    ],
  );
}

async function liveSaleTypes(ctx) {
  try {
    const response = await call(ctx, 'ref/saletypes', { timeoutMs: 10000 });
    return Array.isArray(response.json)
      ? response.json.map((item) => item.transactioN_DESC).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export async function run(db, env, { profileId, ids, all = false, buyerNtn = '' } = {}) {
  const { store, profile, isDefault } = await target(db, profileId);
  if (store.mode === 'production')
    throw badRequest('The scenarios run in the sandbox. Switch the mode to sandbox first.');
  const currentTokenFor = tokenFor(env, store.mode, profile, isDefault);
  if (!currentTokenFor.isSet)
    throw badRequest(
      `The sandbox token is not set. Add ${currentTokenFor.name} under Settings in the Console.`,
    );
  const ctx = {
    db,
    env,
    mode: store.mode,
    token: currentTokenFor.token,
    mockDown: store.mock_down,
  };
  const mine = new Map(
    (await db.all('SELECT * FROM fbr_scenarios WHERE profile_id = ?', [profile.id])).map((item) => [
      item.scenario_id,
      item,
    ]),
  );
  const wanted = SCENARIOS.filter((scenario) =>
    ids?.length ? ids.includes(scenario.id) : all || scenario.retail,
  );
  const known = store.mode === 'mock' ? SALE_TYPES : await liveSaleTypes(ctx);
  const results = [];
  for (const item of wanted) {
    const object = mine.get(item.id) || {};
    const wantType = object.sale_type || item.sale_type;
    const saleType =
      known.find((entry) => norm(entry) === norm(wantType)) ||
      known.find(
        (entry) => norm(entry).includes(norm(wantType)) || norm(wantType).includes(norm(entry)),
      ) ||
      wantType;
    const rate =
      object.rate ||
      (item.id === 'SN026' || item.id === 'SN002' ? store.defaults.rate : '') ||
      DEFAULT_RATE(saleType);
    const rv = Number(String(rate).replace('%', '')) || 0;
    const paid = 1180;
    const excl = money2(paid / (1 + rv / 100));
    const registered = item.buyer === 'Registered';
    let outcome;
    if (registered && !/^(\d{7}|\d{13})$/.test(buyerNtn)) {
      outcome = {
        status: 'todo',
        error: 'Needs the NTN of a registered buyer. Type one above and run it again.',
      };
    } else {
      const body = {
        invoiceType: 'Sale Invoice',
        invoiceDate: new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10),
        sellerNTNCNIC: profile.ntn,
        sellerBusinessName: profile.business_name,
        sellerProvince: profile.province,
        sellerAddress: profile.address,
        buyerNTNCNIC: registered ? buyerNtn : '',
        buyerBusinessName: registered ? 'Registered test buyer' : 'Walk-in customer',
        buyerProvince: profile.province,
        buyerAddress: profile.address,
        buyerRegistrationType: item.buyer,
        scenarioId: item.id,
        items: [
          {
            hsCode: object.hs_code || store.defaults.hs_code || '0101.2100',
            productDescription: 'Sandbox test item',
            rate,
            uoM: object.uom || store.defaults.uom || 'Numbers, pieces, units',
            quantity: 1,
            totalValues: paid,
            valueSalesExcludingST: excl,
            fixedNotifiedValueOrRetailPrice: 0,
            salesTaxApplicable: money2(paid - excl),
            salesTaxWithheldAtSource: 0,
            extraTax: 0,
            furtherTax: 0,
            sroScheduleNo: '',
            fedPayable: 0,
            discount: 0,
            saleType,
            sroItemSerialNo: '',
          },
        ],
      };
      try {
        const currentVerdict = verdict(await call(ctx, 'post', { body, timeoutMs: 15000 }));
        outcome = currentVerdict.ok
          ? { status: 'passed', number: currentVerdict.number, error: null }
          : {
              status: 'failed',
              error: `${currentVerdict.code ? `${currentVerdict.code}: ` : ''}${currentVerdict.message}`,
            };
      } catch (error) {
        if (!(error instanceof Unreachable)) throw error;
        outcome = { status: 'failed', error: `FBR could not be reached (${error.message})` };
      }
    }
    await db.run(
      `INSERT INTO fbr_scenarios (profile_id, scenario_id, status, invoice_number, error, at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (profile_id, scenario_id) DO UPDATE SET status = excluded.status, invoice_number = excluded.invoice_number, error = excluded.error, at = excluded.at`,
      [profile.id, item.id, outcome.status, outcome.number || null, outcome.error, nowIso()],
    );
    results.push({ id: item.id, ...outcome });
  }
  return {
    ran: results.length,
    passed: results.filter((result) => result.status === 'passed').length,
    results,
  };
}
