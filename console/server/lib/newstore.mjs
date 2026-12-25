// Setting up a store for someone other than the owner starts only after its contract is signed.
//   1. "Set up this store" makes the contract and emails every signer, and keeps the request (this file calls it "waiting")
//   2. when the last person signs, the saved request is started exactly as it was typed
// The owner's own stores need no contract and start straight away.
import * as db from '../../../scripts/lib/db.mjs';
import { listCustomers, loadSettings, slugify } from '../../../scripts/lib/customers.mjs';
import * as ops from '../../../scripts/lib/ops/index.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import { actorStore } from './actor.mjs';
import * as ct from './contracts.mjs';
import * as esign from './esign.mjs';
import * as td from './teamdata.mjs';
import * as bill from './invoices.mjs';
import { cache, launch } from '../tasks.mjs';

const KIND = 'setup_wait';
export const waiting = () => db.all(KIND).map((item) => item.value);
export const waitingFor = (slug) => db.get(KIND, slug) || null;
const forget = (slug) => db.del(KIND, slug);

export const slugOf = (body) =>
  String(body.slug || slugify(String(body.name || '')))
    .trim()
    .toLowerCase();
const jobKey = (body) =>
  `new:${String(body.slug || body.name || 'store')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')}`;

// A store that started after signing has nobody watching the screen, and the password is shown only once:
// email the login to the person who asked for the store.
async function mailLogin(done, to, log, kind = 'contract') {
  if (!to || !done?.password) return;
  const lines = [
    `Store:       ${done.name}`,
    `Login:       ${done.adminEmail}`,
    `Password:    ${done.password}`,
    ...(kind === 'member' ? [] : [`Valid until: ${String(done.validUntil || '').slice(0, 10)}`]),
    ...(done.url ? [`Admin:       ${done.url}/admin`] : []),
  ];
  try {
    await bill.sendMail({
      to,
      subject: `${done.name} is ready`,
      text:
        kind === 'member'
          ? `Your store ${done.name} is ready.\n\n${lines.join('\n')}\n\nSign in at the Admin address above and change the password first.`
          : `The contract for ${done.name} is signed and the store is set up.\n\n${lines.join('\n')}\n\nSend the login to the customer and ask them to change the password after signing in.`,
    });
    log(`The login details were emailed to ${to}.`);
  } catch (error) {
    log(
      `The store is ready, but the login details could not be emailed (${error.message}). They are in this log.`,
    );
    log(lines.join('\n'));
  }
}

// Starts the set-up task now.
export function startNow(body, by, { emailLogin = false, slug = '' } = {}) {
  return actorStore.run({ email: by.email || '', role: by.role || '', via: by.via || [] }, () =>
    launch(
      `Set up ${String(body.name || 'new store').slice(0, 40)}`,
      async (log) => {
        try {
          const done = await ops.onboard(
            { ...body, createdBy: by.email || '', createdByRole: by.role || '' },
            log,
          );
          cache.clear();
          if (slug) forget(slug); // built: the store itself now shows the contract
          if (emailLogin)
            await mailLogin(done, by.email, log, emailLogin === 'member' ? 'member' : 'contract');
          return done;
        } catch (error) {
          if (slug) {
            // nothing was built, so the signed contract has nothing to cover
            forget(slug);
            const kept = ct.get(slug);
            if (kept) ct.save(ct.end(kept, `The store could not be set up: ${error.message}`));
          }
          throw error;
        }
      },
      jobKey(body),
    ),
  );
}

// A sales partner or admin asked for a store: make its contract, email the signers and keep the request until they have signed.
export async function holdForContract(body, by, origin) {
  const slug = slugOf(body);
  const name = String(body.name || '').trim();
  if (!name) throw new UserError('Give the store a name.');
  if (!/^[a-z][a-z0-9-]{1,30}$/.test(slug))
    throw new UserError(
      'The store id must be 2 to 31 letters, numbers or dashes, starting with a letter.',
    );
  if (listCustomers().some((item) => item.slug === slug) || waitingFor(slug))
    throw new UserError(
      `A store called "${name}" already exists or is waiting for its contract (id "${slug}"). Choose a different name.`,
    );
  await ops.onboard({ ...body, createdBy: by.email, createdByRole: by.role }, () => {}, {
    checkOnly: true,
  }); // everything wrong with the request is said now, not after the signatures
  esign.publicOrigin(origin); // fails with a plain message when the signing links cannot be reached
  const terms = ct.cleanTerms(body.contract, { currency: loadSettings().bill_currency || 'Rs.' }); // the owner, charges and timeline
  const partner = by.role === 'manager' ? by.email : '';
  // a store an admin brings in belongs to the admins there are today: later admins neither see it nor sign for it
  const circle =
    by.role === 'admin'
      ? (await td.members()).filter((item) => item.role === 'admin').map((item) => item.email)
      : null;
  const contract = ct.save(
    ct.build({
      store: name,
      slug,
      terms,
      partner,
      circle,
      holder: circle ? by.email : '',
      company: loadSettings().bill_business || 'eStore Operations Inc.',
    }),
  );
  db.put(KIND, slug, {
    slug,
    name,
    body,
    by: { email: by.email, role: by.role, via: by.via || [] },
    at: new Date().toISOString(),
  });
  const approvers = await td.signers();
  const signers = ct.progress(contract, approvers).waitingFor;
  const problems = [];
  let sent = 0;
  for (const email of signers) {
    try {
      await esign.send({ kind: 'contract', email, slug, by: by.email, origin });
      sent += 1;
    } catch (error) {
      problems.push(`${email}: ${error.message}`);
    }
  }
  if (!sent) {
    // nobody could be emailed (for example email is not set up): do not leave a request that can never be signed
    forget(slug);
    db.del('contract', slug);
    throw new UserError(problems.join(' ') || 'Nobody could be emailed the contract.');
  }
  return { waiting: true, slug, name, emailed: sent, problems };
}

// Called after every signature. When the contract of a waiting store is fully signed, its set-up starts.
export async function releaseIfSigned(slug) {
  const held = waitingFor(slug);
  const contract = ct.get(slug);
  if (!held || !contract) return null;
  const approvers = await td.signers();
  if (ct.progress(contract, approvers).waitingFor.length) return null;
  if (held.started) return null; // already running: two signatures at the same moment cannot start it twice
  db.put(KIND, slug, { ...held, started: true });
  return startNow(held.body, held.by, { emailLogin: true, slug });
}

// The request is withdrawn before anything was built: the waiting request and its contract go away.
export function cancel(slug) {
  if (!waitingFor(slug)) throw new UserError('This store is not waiting for its contract.');
  forget(slug);
  db.del('contract', slug);
}

esign.onSigned(({ kind, slug }) => (kind === 'contract' ? releaseIfSigned(slug) : null));
