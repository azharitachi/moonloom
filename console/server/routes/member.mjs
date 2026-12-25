// What a person with a free account may do: see their own store, make it, and read what happened. Nothing else is reachable.
import { listCustomers, loadSettings, slugify } from '../../../scripts/lib/customers.mjs';
import * as ops from '../../../scripts/lib/ops/index.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import { startNow, slugOf } from '../lib/newstore.mjs';
import * as free from '../lib/freetier.mjs';
import { forget, jobs, launch, statusOf } from '../tasks.mjs';
import { Denied } from '../errors.mjs';

const memberJobs = new Map(); // job id -> who started it

// The set-up that is still running for this person, if any (they may reload the page while it works).
const settingUp = (email) =>
  [...memberJobs].find(([id, who]) => who === email && jobs.get(id)?.status === 'running')?.[0] ||
  null;

// Stores are given their own address under the platform's domain when the Console has the domain and its access token.
const ownAddressReady = () => {
  const settings = loadSettings();
  return !!settings.domain && !!settings.cfToken;
};

const support = () => {
  const settings = loadSettings();
  const way = settings.support_email || settings.support_phone || settings.support_whatsapp || '';
  return { name: settings.support_name || 'support', way };
};

// When the trial ends (support may have extended it) and how much of the plan is used, from the store itself. Empty when it cannot be read now.
const endOf = async (rec) => {
  if (!rec.url) return {};
  try {
    const status = await Promise.race([
      statusOf(rec),
      new Promise((resolve) => setTimeout(resolve, 4000, null)),
    ]);
    const sub = status?.subscription || status;
    const used = status?.usage || {};
    return {
      ...(sub?.expiresAt
        ? { startedAt: sub.startedAt, endsAt: sub.expiresAt, daysLeft: sub.daysLeft }
        : {}),
      used: {
        products: used.products ?? null,
        categories: used.categories ?? null,
        promotions: used.promotions ?? null,
      },
    };
  } catch {
    return {};
  }
};
const storeView = (rec, end = {}) => ({
  ...end,
  name: rec.name,
  slug: rec.slug,
  url: rec.url || '',
  adminUrl: rec.url ? `${rec.url}/admin` : '',
  adminEmail: rec.adminEmail,
  since: rec.onboardedAt || '',
  live: !!rec.url,
});

export async function memberRoutes(actor, method, path, body) {
  const email = String(actor.email).toLowerCase();
  if (method === 'GET' && path === '/api/member') {
    const contact = support();
    const running = settingUp(email);
    return {
      email,
      settingUp: running,
      stores: await Promise.all(
        free.storesOf(email).map(async (rec) => storeView(rec, await endOf(rec))),
      ),
      canCreate: !running && free.storesOf(email).length < free.STORES_PER_MEMBER,
      plan: { ...free.FREE_LIMITS, trialMonths: free.TRIAL_MONTHS },
      looks: ops.presets(),
      support: contact,
    };
  }
  if (method === 'POST' && path === '/api/member/stores') {
    const contact = support();
    if (settingUp(email))
      throw new UserError('Your store is still being set up. Please wait a minute.');
    free.assertMayCreate(email, contact.way ? ` (${contact.way})` : '');
    const name = String(body.name || '').trim();
    if (!name) throw new UserError('Give your store a name.');
    const slug = slugOf({ name, slug: slugify(name) });
    free.assertNameOk(slug);
    free.assertNameFree(slug, listCustomers());
    const job = startNow(
      free.freeStoreBody({ name, slug, preset: body.preset, email, ownAddress: ownAddressReady() }),
      { email, role: 'member' },
      { emailLogin: 'member' },
    );
    memberJobs.set(job, email);
    return { job };
  }
  const removal = /^\/api\/member\/stores\/([a-z][a-z0-9-]*)\/remove$/.exec(path);
  if (method === 'POST' && removal) {
    // Only a store that never went online: so a failed set-up does not lock the person out of trying again.
    if (settingUp(email)) throw new UserError('Your store is still being set up. Please wait.');
    const rec = free.storesOf(email).find((item) => item.slug === removal[1]);
    if (!rec) throw new UserError('Unknown store.');
    if (rec.url)
      throw new UserError(
        `Your store is online, so it cannot be removed here. Please contact ${support().name}.`,
      );
    const job = launch(
      `Remove ${rec.name}`,
      async (log) => {
        await ops.deleteStore(rec, log, { force: true });
        forget(rec.slug);
      },
      `new:${rec.slug}`,
    );
    memberJobs.set(job, email);
    return { job };
  }
  const progress = /^\/api\/member\/jobs\/([a-f0-9]+)$/.exec(path);
  if (method === 'GET' && progress) {
    const job = jobs.get(progress[1]);
    if (!job || memberJobs.get(progress[1]) !== email) throw new UserError('Unknown task.');
    return {
      status: job.status,
      since: job.startedAt,
      stages: /^set up /i.test(job.title) ? free.stagesOf(job.lines, job.status === 'done') : [],
      message:
        job.status === 'failed'
          ? `We could not set up your store. Please try again, or contact ${support().name}.`
          : '',
    };
  }
  if (method === 'GET' && path === '/api/member/activity')
    return { tasks: free.activityOf(email, (id) => jobs.get(id)?.lines) };
  throw new Denied('Your account does not include this.');
}
