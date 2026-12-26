// node scripts/cloud-console-sync.mjs --email=you@example.com --password='a long password' --cf-token=... [--resend-key=...] [--turnstile-site-key=... --turnstile-secret=...]
//
// Puts the eStore Operations Console online, on Cloudflare, behind a password and an emailed sign-in code, and prints its address.
// Run it again any time to update the online console to this version (add --keep-login to keep the same password).
import { randomBytes, pbkdf2Sync } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UserError, parseArgs, root, run } from './lib/subscription-core.mjs';
import { listCustomers, loadSettings } from './lib/customers.mjs';
import * as db from './lib/db.mjs';
import { clean } from './lib/admins.mjs';
import { isTransient, withRetries } from './lib/retry.mjs';

const HELP = `
Put the eStore Operations Console online (Cloudflare container, password + emailed code).

  node scripts/cloud-console-sync.mjs --email=you@example.com --password='at least 12 characters' --cf-token=TOKEN

Needed the first time:
  --email        where the sign-in code is sent, and the email you sign in with
  --password     at least 12 characters
  --turnstile-site-key / --turnstile-secret   the keys of a Cloudflare Turnstile widget (dash.cloudflare.com → Turnstile). Needed to open
                 free sign-up: without them the sign-in page shows no "Create a free account" button.
  --resend-key   a Resend API key for the sign-in emails. Not needed if you already saved one in the console's billing settings.

The Cloudflare access token is NOT needed here: this command publishes with your Cloudflare sign-in on this computer
(npx wrangler login), and the online console keeps its own token in its settings (Setup page). If you use --upload-customers
and a token is already saved in your console settings, the online console starts with it.

Optional:
  --cf-token     only if this computer is not signed in to Cloudflare, or to give the online console its token right away
  --from         "Name <address>" the code email comes from (default: Resend's test sender, which only delivers to YOUR Resend account email)
  --account      Cloudflare account id (only if your token can see more than one account)
  --name         name of the online console (default moonloom-console)
  --upload-customers   copy your live stores' records, settings and invoices from this computer into the online console
  --secrets-only the console was already published but the run stopped at "Saving the login": run the same command again with this added, and it saves the login without rebuilding
  --retries      how many times to try the image upload when Cloudflare's registry times out (default 6; layers already sent are kept)
  --keep-login   update only; keep the current email, password and keys (you can still add --from to change the sender)

Needs Docker running on this computer (it builds the container image) and a Cloudflare plan that includes Containers.
`;
const { opts } = parseArgs();
if (opts.help || opts.h) {
  console.log(HELP);
  process.exit(0);
}
const log = (line) => console.log(line);
const str = (key, ...fallbacks) => {
  const opt = opts[key];
  return (opt && opt !== true ? String(opt) : fallbacks.find(Boolean) || '').trim();
};

const prev = db.get('cloud', 'main') || {
  name: opts.name && opts.name !== true ? String(opts.name) : '',
};
const settings = loadSettings();
const keep = !!opts['keep-login'];

try {
  const name = str('name', prev.name, 'moonloom-console').toLowerCase();
  if (!/^[a-z][a-z0-9-]{2,40}$/.test(name))
    throw new UserError('--name may use lowercase letters, numbers and dashes.');
  const bucket = `${name}-state`; // only the old saved-state archive lives here now
  const dbName = `${name}-db`;
  const token = str('cf-token', process.env.CLOUDFLARE_API_TOKEN); // optional: otherwise this computer's wrangler sign-in is used
  let email = '';
  let password = '';
  let resend = '';
  let from = '';
  if (keep) {
    if (!prev.name)
      throw new UserError(
        'This computer does not know your online console (its record is missing). If it is already online, add its name: --name=moonloom-console (the name before .workers.dev). Otherwise run it once with --email and --password.',
      );
  } else {
    email = str('email').toLowerCase();
    password = str('password');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
      throw new UserError('Add the email for sign-in codes:  --email=you@example.com');
    if (password.length < 12)
      throw new UserError('The password needs at least 12 characters:  --password="..."');
    resend = str('resend-key', process.env.RESEND_API_KEY, settings.resendKey);
    if (!resend)
      throw new UserError(
        'The sign-in codes are emailed with Resend. Save your Resend key in the console (Billing settings) and run this again, or add  --resend-key=...  once.',
      );
    from = str(
      'from',
      settings.bill_email && `eStore Operations Console <${settings.bill_email}>`,
      'eStore Operations Console <onboarding@resend.dev>',
    );
  }

  // ---- checks -------------------------------------------------------------------------------------------------------------
  log('Checking Docker…');
  try {
    await run('docker', ['info']);
  } catch {
    throw new UserError(
      'Docker is not running. Start Docker Desktop (or the Docker service), then run this again. Docker builds the container image.',
    );
  }

  let account = str('account', prev.account);
  let env = {};
  if (token) {
    log('Checking your Cloudflare token…');
    const api = async (path) => {
      const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      return response.json().catch(() => ({}));
    };
    const ver = await api('/user/tokens/verify');
    if (!ver.success)
      throw new UserError(
        'Cloudflare did not accept that token. Create a new one (README, "Online console") and try again.',
      );
    if (!account) {
      const accts = (await api('/accounts')).result || [];
      if (accts.length === 1) account = accts[0].id;
      else
        throw new UserError(
          accts.length
            ? `Your token can see ${accts.length} accounts. Add --account=ID for the one to use: ${accts.map((acct) => `${acct.name} = ${acct.id}`).join(', ')}`
            : 'The token cannot see any account. Give it "Account Settings: Read" and try again.',
        );
    }
    env = { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account };
  } else {
    log('Checking your Cloudflare sign-in on this computer…');
    // Signed in = `wrangler whoami` ran and does not say "not authenticated". (Its wording changes between versions, so the
    // sentence is not matched.) When it fails, what wrangler said is shown, so the real reason can be read.
    let said = '';
    let signedIn = false;
    try {
      said = await run('npx', ['wrangler', 'whoami']);
      signedIn = !/not authenticated|not logged in/i.test(said);
    } catch (error) {
      said = `${error.message}\n${error.output || ''}`.trim();
    }
    if (!signedIn)
      throw new UserError(
        `${
          isTransient(said)
            ? 'Could not reach Cloudflare to check your sign-in. This is the internet connection (or a VPN or proxy). Check it and run the command again.'
            : 'This computer is not signed in to Cloudflare. Run  npx wrangler login  once, then run this again.'
        }\nWrangler said:\n${said.slice(0, 600) || '(nothing)'}`,
      );
    if (account) env = { CLOUDFLARE_ACCOUNT_ID: account };
  }
  const once = (args, options = {}) => run('npx', ['wrangler', ...args], { env, ...options });
  // Every call to Cloudflare is tried a few times when the connection drops ("fetch failed", resets, timeouts); a wrong login or a
  // bad config is not retried. The image push has its own, longer retries below.
  const wr = (args, options = {}) =>
    withRetries(() => once(args, options), { tries: 4, wait: 5000, log });

  // ---- state bucket -------------------------------------------------------------------------------------------------------
  // Say plainly when the connection (not a permission) is the problem.
  const giveUp = (error, what, permission) =>
    new UserError(
      isTransient(error)
        ? `Could not reach Cloudflare to ${what}. This is the internet connection (or a VPN or proxy), not a permission. Check it and run the command again.\n${error.message}`
        : `Could not ${what}. ${permission}\n${error.message}`,
    );
  log(`Preparing the private storage "${bucket}"…`);
  try {
    await wr(['r2', 'bucket', 'create', bucket]);
  } catch (error) {
    if (!/already exists|10004/i.test(error.message + (error.output || '')))
      throw giveUp(error, 'create the storage bucket', 'Does the token allow R2 (Edit)?');
  }

  // ---- the console's database (D1) --------------------------------------------------------------------------------------
  log(`Preparing the console database "${dbName}"…`);
  try {
    await wr(['d1', 'create', dbName]);
  } catch (error) {
    if (!/already exists|7502/i.test(error.message + (error.output || '')))
      throw giveUp(error, 'create the console database', 'Does the token allow D1 (Edit)?');
  }
  let dbId = '';
  try {
    const info = JSON.parse(await wr(['d1', 'info', dbName, '--json']));
    dbId = info.uuid || info.id || '';
  } catch {
    /* handled below */
  }
  if (!dbId) throw new UserError(`Could not find the id of the console database "${dbName}".`);

  // ---- config -------------------------------------------------------------------------------------------------------------
  const cfg = join(root, 'cloud/wrangler.generated.toml');
  const cfgText = `# Generated by node scripts/cloud-console-sync.mjs. Do not edit.
name = "${name}"
main = "worker.js"
compatibility_date = "2025-09-01"
compatibility_flags = ["nodejs_compat", "enable_ctx_exports"]
workers_dev = true

[[containers]]
class_name = "ConsoleContainer"
image = "../console/Dockerfile"
image_build_context = ".."
instance_type = "standard-1"
max_instances = 1

[[durable_objects.bindings]]
name = "CONSOLE"
class_name = "ConsoleContainer"

[[durable_objects.bindings]]
name = "GATE"
class_name = "Gate"

[[migrations]]
tag = "v1"
new_sqlite_classes = ["ConsoleContainer", "Gate"]

[[r2_buckets]]
binding = "STATE"
bucket_name = "${bucket}"

[[d1_databases]]
binding = "DB"
database_name = "${dbName}"
database_id = "${dbId}"
migrations_dir = "../console/migrations"
`;
  const writeCfg = () => writeFileSync(cfg, cfgText); // written again before the login step: if it was removed meanwhile, this is not an error
  writeCfg();

  // --secrets-only: the console is already published (an earlier run stopped at the login step), so only save the login
  const secretsOnly = !!opts['secrets-only'];
  let url = str('url') || prev.url || '';
  if (!secretsOnly) {
    // ---- the database's tables (numbered migrations in console/migrations/) ---------------------------------------------------
    log('Updating the console database tables…');
    await wr(['d1', 'migrations', 'apply', dbName, '--remote', '-c', cfg]);

    // ---- partners added before the database existed (admins.json in the old bucket) move across once ------------------------
    {
      const tmp = mkdtempSync(join(tmpdir(), 'mladm-'));
      try {
        const item = join(tmp, 'admins.json');
        await wr(['r2', 'object', 'get', `${bucket}/admins.json`, '--file', item, '--remote']);
        const list = clean(JSON.parse(readFileSync(item, 'utf8')));
        if (list.length) {
          const callback = (value) => `'${String(value).replace(/'/g, "''")}'`;
          writeFileSync(
            join(tmp, 'a.sql'),
            list
              .map(
                (entry) =>
                  `INSERT OR IGNORE INTO admins (email, hash, added) VALUES (${callback(entry.email)}, ${callback(entry.hash)}, ${callback(entry.added || new Date().toISOString().slice(0, 10))});`,
              )
              .join('\n'),
          );
          await wr(['d1', 'execute', dbName, '--remote', '--file', join(tmp, 'a.sql'), '-c', cfg]);
          log(`  moved ${list.length} partner login(s) into the database.`);
        }
      } catch {
        /* no old list: nothing to move */
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    }

    // ---- copy the current stores into the database (optional) ----------------------------------------------------------------
    if (opts['upload-customers']) {
      log('Copying your live stores to the online console…');
      const callback = (value) => `'${String(value).replace(/'/g, "''")}'`;
      const rows = [];
      const add = (kind, key, data) =>
        rows.push(
          `INSERT INTO records (kind, key, data) VALUES (${callback(kind)}, ${callback(key)}, ${callback(typeof data === 'string' ? data : JSON.stringify(data))}) ON CONFLICT (kind, key) DO UPDATE SET data = excluded.data;`,
        );
      const live = listCustomers().filter((item) => item.remote || item.driver === 'pg');
      const skipped = listCustomers().length - live.length;
      for (const item of live) {
        add('customer', item.slug, item);
        for (const kind of ['secret', 'env']) {
          const value = db.get(kind, item.slug);
          if (value !== undefined) add(kind, item.slug, value);
        }
        const entry = item.config || `wrangler.${item.slug}.toml`;
        if (existsSync(join(root, entry)))
          add('file', entry, readFileSync(join(root, entry), 'utf8'));
      }
      const settingsNow = db.get('setting', 'main');
      if (settingsNow) add('setting', 'main', settingsNow);
      const meta = db.get('billing', 'meta');
      if (meta) add('billing', 'meta', meta);
      for (const { key, value } of db.all('invoice')) add('invoice', key, value);
      const tmp = mkdtempSync(join(tmpdir(), 'mlup-'));
      const sqlFile = join(tmp, 'copy.sql');
      writeFileSync(sqlFile, rows.join('\n'));
      await wr(['d1', 'execute', dbName, '--remote', '--file', sqlFile, '-c', cfg]);
      rmSync(tmp, { recursive: true, force: true });
      log(
        `  ${live.length} live store(s) copied${skipped ? `; ${skipped} practice store(s) stay on this computer` : ''}.`,
      );
    }

    // ---- deploy -------------------------------------------------------------------------------------------------------------
    log(
      'Building and publishing the console. The first time takes several minutes (it builds the container image)…',
    );
    // Pushing the image to Cloudflare's registry often fails on slow or shaky connections ("timeout awaiting response headers",
    // resets, 5xx). Layers that already arrived are kept, so trying again sends less each time: retry before giving up.
    const out = await withRetries(
      () =>
        once(['deploy', '-c', cfg], {
          // no provenance/SBOM attachments: less to upload, and fewer pushes that the registry stalls on
          env: { ...env, BUILDX_NO_DEFAULT_ATTESTATIONS: '1', DOCKER_BUILDKIT: '1' },
          log: (line) =>
            /https?:\/\/|image|container|uploaded|deployed|version|push/i.test(line) &&
            log(`  ${line}`),
        }),
      { tries: Number(opts.retries) || 6, log },
    );
    url = (out.match(/https:\/\/[^\s]+\.workers\.dev/) || [])[0] || prev.url || '';
  }

  writeCfg();
  if (!keep) {
    log('Saving the login…');
    const salt = randomBytes(16);
    const iter = 100000;
    const hash = pbkdf2Sync(password, salt, iter, 32, 'sha256').toString('hex');
    const secrets = {
      ADMIN_EMAIL: email,
      PASSWORD_HASH: `pbkdf2$${iter}$${salt.toString('hex')}$${hash}`,
      SESSION_SECRET: randomBytes(32).toString('hex'),
      GATE_SECRET: randomBytes(32).toString('hex'),
      RESEND_API_KEY: resend,
      MAIL_FROM: from,
      ...(token ? { CF_API_TOKEN: token, CF_ACCOUNT_ID: account } : {}),
      ...(str('turnstile-site-key') && str('turnstile-secret')
        ? {
            TURNSTILE_SITE_KEY: str('turnstile-site-key'),
            TURNSTILE_SECRET: str('turnstile-secret'),
          }
        : {}),
    };
    const tmp = mkdtempSync(join(tmpdir(), 'mlsec-'));
    const item = join(tmp, 'secrets.json');
    writeFileSync(item, JSON.stringify(secrets), { mode: 0o600 });
    try {
      await wr(['secret', 'bulk', item, '-c', cfg]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  } else {
    if (token) await wr(['secret', 'put', 'CF_API_TOKEN', '-c', cfg], { input: token });
    if (str('from')) await wr(['secret', 'put', 'MAIL_FROM', '-c', cfg], { input: str('from') });
    for (const [flag, name] of [
      ['turnstile-site-key', 'TURNSTILE_SITE_KEY'],
      ['turnstile-secret', 'TURNSTILE_SECRET'],
    ])
      if (str(flag)) await wr(['secret', 'put', name, '-c', cfg], { input: str(flag) });
  }

  db.put('cloud', 'main', {
    name,
    account,
    bucket,
    dbName,
    dbId,
    url,
    createdAt: prev.createdAt || new Date().toISOString(), // the first time the Console was put online: Billing counts Cloudflare costs from here
    deployedAt: new Date().toISOString(),
  });

  console.log(
    `\n✓ Your eStore Operations Console is online:\n\n    ${url || '(open the Workers page in Cloudflare to see its address)'}\n`,
  );
  if (!keep)
    console.log(
      `  Sign in with ${email} and your password. A 6-digit code is emailed to ${email} each time.`,
    );
  if (!keep && /onboarding@resend\.dev/.test(from))
    console.log(
      "  Note: Resend's test sender only delivers to the email of your own Resend account. Use that email, or add --from with a domain you verified in Resend.",
    );
  console.log(
    '  The first page load after a quiet period takes about half a minute while the container starts.\n',
  );
} catch (error) {
  console.error(
    `\n✗ ${error instanceof UserError ? error.message : String(error.message || error)}\n`,
  );
  process.exit(1);
}
