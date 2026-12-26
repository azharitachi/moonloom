// Database migrations: see what a database has run, and run what it has not.
//
//   node scripts/migrate.mjs status [target]     which migrations are done and which are waiting
//   node scripts/migrate.mjs up [target]         run the waiting ones (oldest first); nothing waiting = nothing happens
//
// Target (default: the local D1 that `wrangler dev` uses)
//   --pg                     Postgres, from DATABASE_URL (or --database-url=...)
//   --remote                 the live Cloudflare D1 database
//   --config=wrangler.acme.toml   a customer's wrangler file (with --remote for their live database)
//   --persist-to=DIR         local D1 state folder
// Shortcuts: wrangler d1 migrations apply moonloom --local | db:migrate:remote | db:migrate:pg | db:status
// To add a change to the database, create a new file with: node scripts/new-migration.mjs add_something
import { helpIfAsked } from './lib/help.mjs';
import * as migrations from './lib/migrations.mjs';
import { connect, describeTarget, targetFromOpts } from './lib/subscription-core.mjs';

helpIfAsked(import.meta.url);

const args = process.argv.slice(2);
const cmd = args.find((arg) => !arg.startsWith('--')) || 'status';
const opts = Object.fromEntries(
  args
    .filter((arg) => arg.startsWith('--'))
    .map((arg) => {
      const [key, ...problems] = arg.slice(2).split('=');
      return [key, problems.length ? problems.join('=') : true];
    }),
);
if (!['status', 'up'].includes(cmd)) {
  console.error('Use: status | up   (node scripts/migrate.mjs --help)');
  process.exit(1);
}
const target = targetFromOpts(opts);
console.log(`Database: ${describeTarget(target)}`);
const db = await connect(target);
try {
  if (cmd === 'up') {
    const ran = await migrations.migrate(db, { log: (match) => console.log(match) });
    if (ran.length)
      console.log(`Done: ${ran.length} migration${ran.length === 1 ? '' : 's'} applied.`);
  } else {
    const status = await migrations.status(db);
    for (const item of status.applied)
      console.log(
        `  done     ${item}${status.changed.includes(item) ? '   (EDITED after it ran!)' : ''}`,
      );
    for (const item of status.pending) console.log(`  waiting  ${item.name}`);
    console.log(
      status.pending.length
        ? `${status.pending.length} waiting. Run: node scripts/migrate.mjs up`
        : 'Up to date.',
    );
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.close();
}
