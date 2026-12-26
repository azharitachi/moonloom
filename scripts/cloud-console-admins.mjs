// node scripts/cloud-console-admins.mjs list
// node scripts/cloud-console-admins.mjs add --email=partner@example.com [--password='at least 12 characters']
// node scripts/cloud-console-admins.mjs password --email=partner@example.com [--password=...]
// node scripts/cloud-console-admins.mjs remove --email=partner@example.com
// node scripts/cloud-console-admins.mjs add --email=partner@example.com --role=sales partner
//
// Partners are rows in the console's D1 database (table admins).
// Lets partners sign in to the online console, each with their own email and password (a 6-digit code goes to THEIR email).
// Takes effect straight away: nothing is redeployed. Removing someone signs them out at their next click.
// The owner login (from cloud:console-sync) always works and cannot be removed here.
import { UserError, parseArgs, run } from './lib/subscription-core.mjs';
import * as db from './lib/db.mjs';
import { AdminError, addAdmin, clean, removeAdmin, resetPassword } from './lib/admins.mjs';

const HELP = `
Add partners to the online eStore Operations Console.

  node scripts/cloud-console-admins.mjs list
  node scripts/cloud-console-admins.mjs add --email=partner@example.com [--password='12+ characters']
  node scripts/cloud-console-admins.mjs add --email=person@example.com --role=sales partner   (limited access; their changes need approval)
  node scripts/cloud-console-admins.mjs password --email=partner@example.com [--password=...]
  node scripts/cloud-console-admins.mjs remove --email=partner@example.com

Roles: admin (default) can do everything and approves what sales partners ask for. sales partner has limited access, and every change
a sales partner asks for waits until ALL admins approve it. Sales partners must also accept the legal agreement on first sign-in.
(Sales partners can also be added from the Team screen inside the Console.)

Without --password, a strong one is made and shown once. Give it to the partner over a private channel. They are asked to choose their own password the first time they sign in (also after a reset).
  --cf-token   only if this computer is not signed in to Cloudflare (npx wrangler login)
  --account    Cloudflare account id (only if the token can see several)
`;
const { positional, opts } = parseArgs();
const cmd = positional[0];
if (opts.help || !['list', 'add', 'remove', 'password'].includes(cmd)) {
  console.log(HELP);
  process.exit(opts.help ? 0 : 1);
}
const val = (key) => (opts[key] && opts[key] !== true ? String(opts[key]).trim() : '');

try {
  const state = db.get('cloud', 'main');
  if (!state)
    throw new UserError(
      'The online console has not been set up from this computer yet. Update the online Console first.',
    );
  const env = {
    ...(val('cf-token') ? { CLOUDFLARE_API_TOKEN: val('cf-token') } : {}),
    ...(val('account') || state.account
      ? { CLOUDFLARE_ACCOUNT_ID: val('account') || state.account }
      : {}),
  };
  const wr = (args, options = {}) => run('npx', ['wrangler', ...args], { env, ...options });
  const dbName = state.dbName || `${state.name || 'moonloom-console'}-db`;
  const sql = (command) =>
    wr(['d1', 'execute', dbName, '--remote', '--json', '--command', command]);
  const callback = (value) => `'${String(value).replace(/'/g, "''")}'`;

  let list = [];
  try {
    let out;
    try {
      out = JSON.parse(await sql('SELECT email, hash, added, role FROM admins ORDER BY email'));
    } catch {
      out = JSON.parse(await sql('SELECT email, hash, added FROM admins ORDER BY email')); // before cloud:console-sync applied the roles migration
    }
    list = clean(out?.[0]?.results || []);
  } catch (error) {
    throw new UserError(
      `Could not read the admin list. Is this computer signed in to Cloudflare (npx wrangler login), and has cloud:console-sync been run since the database was introduced?\n${error.message}`,
    );
  }
  let result = {};
  if (cmd === 'list') {
    console.log(
      list.length
        ? list
            .map(
              (item) =>
                `  ${item.email}  [${item.role}]${item.added ? `  (added ${item.added})` : ''}`,
            )
            .join('\n')
        : '  No partners added yet. Only the owner can sign in.',
    );
    process.exit(0);
  }
  const email = val('email');
  if (cmd === 'add') result = addAdmin(list, email, val('password'), '', val('role') || 'admin');
  if (cmd === 'password') result = resetPassword(list, email, val('password'));
  if (cmd === 'remove') result = removeAdmin(list, email);
  const mail = String(email).trim().toLowerCase();
  if (cmd === 'remove') await sql(`DELETE FROM admins WHERE email = ${callback(mail)}`);
  else {
    const row = result.list.find((item) => item.email === mail);
    await sql(
      `INSERT INTO admins (email, hash, added, role, must_change) VALUES (${callback(row.email)}, ${callback(row.hash)}, ${callback(row.added || new Date().toISOString().slice(0, 10))}, ${callback(row.role || 'admin')}, 1) ON CONFLICT (email) DO UPDATE SET hash = excluded.hash, must_change = 1`,
    ).catch(() => {
      throw new UserError(
        'Could not save. Update the online Console first so the Console database has the latest update.',
      );
    });
  }
  if (cmd === 'remove') console.log(`\n✓ ${email} can no longer sign in.\n`);
  else
    console.log(
      `\n✓ ${cmd === 'add' ? `${email} can now sign in` : `New password set for ${email}`} at ${state.url || 'the console address'}\n\n    Email:     ${email}\n    Password:  ${result.password}${result.generated ? '   (shown once: save it now)' : ''}\n\n  A 6-digit code is emailed to ${email} each time they sign in.\n`,
    );
} catch (error) {
  console.error(
    `\n✗ ${error instanceof UserError || error instanceof AdminError ? error.message : String(error.message || error)}\n`,
  );
  process.exit(1);
}
