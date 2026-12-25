// Rolling a store back to how it was before its LAST update (and only the last one).
//
// Every update of a live store first notes: the Worker version that was running, and, for Cloudflare D1, a Time Travel bookmark
// of the database. Rolling back puts the shop code back to that Worker version. Optionally it also restores the database to the
// bookmark, which is exact but throws away everything written since the update (orders, customers, renewals).
// The shop code goes back first: the old code runs fine on the newer database (updates only add tables and columns), so
// shoppers are never served by code that does not match the database.
import { run as defaultRun } from '../../../scripts/lib/subscription-core.mjs';

const noop = () => {};

// `wrangler ... --json` prints a few warning lines before the JSON. Take the JSON part.
function jsonIn(text, open = '[', close = ']') {
  const content = String(text);
  const end = content.lastIndexOf(close);
  for (
    let counter = content.indexOf(open);
    counter >= 0 && counter < end;
    counter = content.indexOf(open, counter + 1)
  ) {
    try {
      return JSON.parse(content.slice(counter, end + 1));
    } catch {
      /* a bracket in a warning line: try the next one */
    }
  }
  return null;
}

// The Worker version that is live now = the newest deployment's version that has all the traffic.
export function liveVersionId(text) {
  const list = jsonIn(text, '[', ']');
  if (!Array.isArray(list) || !list.length) return '';
  const newest = [...list].sort((left, right) =>
    String(right.created_on).localeCompare(String(left.created_on)),
  )[0];
  const version = (newest.versions || [])
    .slice()
    .sort((left, right) => (right.percentage || 0) - (left.percentage || 0))[0];
  return version?.version_id || '';
}

export function bookmarkOf(text) {
  const currentJsonIn = jsonIn(text, '{', '}');
  const fromJson =
    currentJsonIn?.bookmark || currentJsonIn?.result?.bookmark || currentJsonIn?.current_bookmark;
  if (fromJson) return String(fromJson);
  return (
    (String(text).match(/\b(0000[0-9a-f]{4,}-[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{20,})\b/i) ||
      [])[1] || ''
  );
}

// Before an update. Never throws: a store that cannot note its state is still updated, it just cannot be rolled back.
export async function snapshot({
  config,
  d1Name,
  driver,
  exec = defaultRun,
  log = noop,
  now = () => new Date(),
}) {
  const out = { at: now().toISOString(), workerVersionId: '', bookmark: '', driver, d1Name };
  try {
    const match = await exec('npx', ['wrangler', 'deployments', 'list', '-c', config, '--json'], {
      log: noop,
    });
    out.workerVersionId = liveVersionId(match);
  } catch (error) {
    log(`(Could not read the version running now: ${String(error.message).split('\n')[0]})`);
  }
  if (driver === 'd1') {
    try {
      const match = await exec(
        'npx',
        ['wrangler', 'd1', 'time-travel', 'info', d1Name, '-c', config, '--json'],
        { log: noop },
      );
      out.bookmark = bookmarkOf(match);
    } catch (error) {
      log(`(Could not note the database state: ${String(error.message).split('\n')[0]})`);
    }
  }
  return out;
}

// What the Console shows and asks.
export const describeRollback = (result) =>
  result
    ? {
        fromVersion: result.fromVersion || '',
        toVersion: result.toVersion || '',
        at: result.at,
        canRestoreDatabase: result.driver === 'd1' && !!result.bookmark,
        canRollBackShop: !!result.workerVersionId,
        driver: result.driver,
        where: result.where || null,
      }
    : null;

// Puts the shop code (and optionally the database) back. Returns what happened.
export async function rollBack({
  r: result,
  config,
  database = false,
  exec = defaultRun,
  log = noop,
}) {
  if (!result)
    throw new Error(
      'There is no earlier update to roll back to. Only the last update can be rolled back.',
    );
  if (!result.workerVersionId)
    throw new Error(
      'The version that was running before the last update was not noted, so it cannot be rolled back.',
    );
  if (database && !(result.driver === 'd1' && result.bookmark))
    throw new Error(
      result.driver === 'pg'
        ? 'The database of a Postgres store cannot be restored from here. Roll back the shop only, or restore the data yourself (in Neon, to the time just before the update).'
        : 'The database state before the update was not noted, so it cannot be restored.',
    );
  log('Putting the previous version of the shop back…');
  await exec(
    'npx',
    [
      'wrangler',
      'rollback',
      result.workerVersionId,
      '-c',
      config,
      '--message',
      `Rolled back from the Console to ${result.fromVersion || 'the previous version'}`,
      '--yes',
    ],
    { log: (line) => /rollback|version|deploy|success/i.test(line) && log(line) },
  );
  let undo = '';
  if (database) {
    log('Restoring the database to how it was before the update…');
    const match = await exec(
      'npx',
      [
        'wrangler',
        'd1',
        'time-travel',
        'restore',
        result.d1Name,
        '--bookmark',
        result.bookmark,
        '-c',
        config,
      ],
      { input: 'y\n', log: (line) => /bookmark|restor/i.test(line) && log(line) },
    );
    undo = bookmarkOf(match) && bookmarkOf(match) !== result.bookmark ? bookmarkOf(match) : '';
    if (undo) log(`To undo the restore, the database state just before it was ${undo}.`);
  }
  return { restoredDatabase: !!database, undoBookmark: undo };
}
