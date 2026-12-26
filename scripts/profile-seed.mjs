// Fills the test server (node tests/e2e/run.mjs --serve) with the full-store workbook so there is something to measure.
//   node scripts/profile-seed.mjs --url=http://localhost:8799 --state=.e2e-state
import { execFileSync } from 'node:child_process';

const arg = (key, data) =>
  process.argv.find((item) => item.startsWith(`--${key}=`))?.slice(key.length + 3) ?? data;
const base = arg('url', 'http://localhost:8799');
const STATE = arg('state', '.e2e-state');
const now = new Date().toISOString();
const sql = (query) =>
  execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', 'moonloom', '--local', '--persist-to', STATE, '--command', query],
    { stdio: 'ignore' },
  );
for (const item of [
  `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 0, '${now}');`,
  `DELETE FROM store_pos; INSERT INTO store_pos (id, pos_enabled, max_cashiers, updated_at) VALUES (1, 1, 0, '${now}');`,
  `DELETE FROM store_rx; INSERT INTO store_rx (id, rx_enabled, updated_at) VALUES (1, 1, '${now}');`,
  `DELETE FROM store_warehouse; INSERT INTO store_warehouse (id, enabled, max_warehouses, updated_at) VALUES (1, 1, 0, '${now}');`,
])
  sql(item);
const jsonHeaders = { origin: base, 'content-type': 'application/json' };
const tok = await (
  await fetch(`${base}/api/app-token`, { method: 'POST', headers: jsonHeaders })
).json();
jsonHeaders['x-app-token'] = tok.token;
const login = await (
  await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ email: 'admin@moonloom.pk', password: 'ChangeMe123!' }),
  })
).json();
const { default: readXlsxFile } = await import('../web/node_modules/read-excel-file/node/index.js');
const { sheetsToBody } = await import('../web/src/admin/lib/xlsxSheets.js');
const body = sheetsToBody(await readXlsxFile('web/public/full-store.xlsx'));
const response = await fetch(`${base}/api/admin/import`, {
  method: 'POST',
  headers: { ...jsonHeaders, authorization: `Bearer ${login.token}` },
  body: JSON.stringify({ mode: 'merge', sheets: body }),
});
console.log('import', response.status, (await response.text()).slice(0, 200));
