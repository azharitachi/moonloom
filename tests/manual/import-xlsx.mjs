// Runs the Excel import against a running API, the same code as Admin -> Import.
//
//   node tests/manual/import-xlsx.mjs [file.xlsx] [--dry] [--mode=merge|replace]
//   node tests/manual/import-xlsx.mjs [file.xlsx] [--dry] [--mode=replace]
//
// Arguments
//   file.xlsx         the workbook to import (default web/public/sample-store.xlsx)
//   --dry             check the file and print what would happen; change nothing
//   --mode=merge      (default) add new rows, update existing ones, keep everything else
//   --mode=replace    make the catalogue match the workbook: products, categories and filters not in the file are removed
// Environment variables
//   API               address of the running server (default http://localhost:8787, i.e. `wrangler dev`)
//   ADMIN_EMAIL, ADMIN_PASSWORD   the admin to sign in as (defaults: the seeded admin)
import readXlsxFile from '../../web/node_modules/read-excel-file/node/index.js';
import { sheetsToBody } from '../../web/src/admin/lib/xlsxSheets.js';
import { helpIfAsked } from '../../scripts/lib/help.mjs';

helpIfAsked(import.meta.url);
const args = process.argv.slice(2);
const file = args.find((arg) => !arg.startsWith('--')) || 'web/public/sample-store.xlsx';
const dry = args.includes('--dry');
const mode = (args.find((arg) => arg.startsWith('--mode=')) || '--mode=merge').split('=')[1];
const base = process.env.API || 'http://localhost:8787';
const login = await (
  await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: process.env.ADMIN_EMAIL || 'admin@moonloom.pk',
      password: process.env.ADMIN_PASSWORD || 'ChangeMe123!',
    }),
  })
).json();
// the API only accepts changes from the app: act like it (Origin + app token)
const appTok = (
  await (await fetch(`${base}/api/app-token`, { method: 'POST', headers: { origin: base } })).json()
).token;
const body = sheetsToBody(await readXlsxFile(file));
const res = await (
  await fetch(`${base}/api/admin/import${dry ? '?dry=1' : ''}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${login.token}`,
      origin: base,
      'x-app-token': appTok,
    },
    body: JSON.stringify({ mode, sheets: body }),
  })
).json();
console.log(JSON.stringify(res, null, 1).slice(0, 3500));
