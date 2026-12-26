// node scripts/e2e-summary.mjs
// After `node tests/e2e/run.mjs`: writes which stage failed and which browser tests failed to the GitHub run summary
// (GITHUB_STEP_SUMMARY), and adds an error annotation for the first failed tests. Prints to the terminal when run outside GitHub.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';

const read = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
const stage = read('e2e-report/stage.json');
const shop = read('e2e-report/results.json') || [];
const console_ = read('e2e-report/console-results.json') || [];
const failed = [...shop, ...console_].filter((item) => !item.pass);
const total = shop.length + console_.length;

const cell = (text) =>
  String(text ?? '')
    .replaceAll('|', '\\|')
    .replaceAll('\n', ' ')
    .slice(0, 300);
const lines = ['## E2E tests', ''];
if (!stage && !failed.length) {
  lines.push(`All ${total} checks passed.`);
} else {
  if (stage) lines.push(`**Failed stage:** ${stage.stage}`, '');
  if (failed.length) {
    lines.push(
      `**${failed.length} of ${total} checks failed:**`,
      '',
      '| Section | Check | Error | Screenshot |',
      '|---|---|---|---|',
      ...failed.map(
        (item) =>
          `| ${cell(item.section)} | ${cell(item.name)} | ${cell(item.error)} | ${item.shot ? `\`${cell(basename(item.shot))}\`` : ''} |`,
      ),
      '',
      // A job summary cannot show images from the runner, so the screenshots are one download away
      process.env.ARTIFACT_URL
        ? `Screenshots of the failed checks: [download the e2e-report artifact](${process.env.ARTIFACT_URL}) and open the file named in the table.`
        : 'Screenshots of the failed checks are in the **e2e-report** artifact at the bottom of this page.',
    );
  } else if (stage) {
    lines.push(
      stage.stage.includes('browser tests')
        ? 'The tests stopped before reporting results; see the job log.'
        : 'It failed before any browser test ran; see the job log of this step.',
    );
  }
}

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
  const escape = (text) =>
    String(text).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  const escapeTitle = (text) => escape(text).replaceAll(',', '%2C').replaceAll(':', '%3A');
  for (const item of failed.slice(0, 10))
    console.log(
      `::error title=${escapeTitle(`E2E failed in ${item.section ?? 'tests'}`)}::${escape(`${item.name}\n${item.error ?? ''}`)}`,
    );
} else {
  console.log(lines.join('\n'));
}
