// End-to-end browser test: drives a real Chromium through every feature of the store except sending email.
//
//   node tests/e2e/run.mjs                 starts a throw-away local server (own database in .e2e-state), runs everything, stops it
//   node tests/e2e/run.mjs --headed     watch the browser
//   node tests/e2e/run.mjs --only=shop,checkout     run some sections only (names are listed at the bottom of this file)
//   E2E_URL=http://localhost:8787 node tests/e2e/main.mjs     run against a server you started yourself (it must be an EMPTY test store)
//   Sections, in order: security, admin-auth, import, categories, filters, products, shop, promotions, customer, checkout, orders,
//   customers, dashboard, settings, appearance, mobile, keyboard, wiki, options, subscription (the last one needs the full e2e run: it edits the test database)
//   Environment: E2E_URL (server), E2E_STATE (set by run.mjs), ADMIN_EMAIL / ADMIN_PASSWORD (test admin)
//
// This file runs the sections in tests/e2e/sections (one file per section, run in file-name order); the shared helpers are in tests/e2e/harness.mjs. tests/e2e/run.mjs prepares the server. Screenshots of failures go to e2e-report/.
import { readdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { helpIfAsked } from '../../scripts/lib/help.mjs';
import { BASE, REPORT, api, headed, only, results, sections, state } from './harness.mjs';

helpIfAsked(import.meta.url);

const dir = new URL('./sections/', import.meta.url);
for (const item of readdirSync(dir)
  .filter((entry) => entry.endsWith('.mjs'))
  .sort())
  await import(new URL(item, dir));

// ================================================================ run
const names = sections.map((section) => section.name);
if (only)
  for (const item of only)
    if (!names.includes(item)) {
      console.error(`Unknown section "${item}". Sections: ${names.join(', ')}`);
      process.exit(2);
    }

try {
  await fetch(`${BASE}/api/app-token`, { method: 'POST', headers: { origin: BASE } });
} catch {
  console.error(
    `Cannot reach ${BASE}. Start the test server with "node tests/e2e/run.mjs" (it does that for you), or set E2E_URL.`,
  );
  process.exit(2);
}

await api.login();
const browser = await chromium.launch({ headless: !headed, slowMo: headed ? 150 : 0 });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await context.addInitScript(() => localStorage.setItem('ml_show_all', '1'));
const page = await context.newPage();
for (const section of sections) {
  if (only && !only.includes(section.name)) continue;
  state.current = section.name;
  console.log(`\n▸ ${section.name}`);
  try {
    await section.fn(page, browser);
  } catch (error) {
    results.push({
      section: section.name,
      name: 'section setup',
      pass: false,
      error: error.message,
    });
    console.log(`  ✗ section setup: ${error.message}`);
  }
  await context.clearCookies();
  await page
    .evaluate(() => {
      try {
        localStorage.clear();
        sessionStorage.clear();
      } catch {
        /* blank page */
      }
    })
    .catch(() => {});
}
await browser.close();

const failed = results.filter((result) => !result.pass);
writeFileSync(`${REPORT}/results.json`, JSON.stringify(results, null, 2));
console.log(
  `\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `, ${failed.length} failed (screenshots in ${REPORT}/)` : ''}`,
);
process.exit(failed.length ? 1 : 0);
