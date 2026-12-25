// The free trial for people who make their own store: what they get, how long it lasts, and the words used when talking to them.
import * as db from '../../../scripts/lib/db.mjs';
import { listCustomers } from '../../../scripts/lib/customers.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';

// What a trial store may hold. No couriers, no branches, no team logins: those extras are simply never switched on.
export const FREE_LIMITS = Object.freeze({
  maxProducts: 100,
  maxVariants: 5,
  maxCategories: 5,
  maxPromotions: 2,
});
export const STORES_PER_MEMBER = 1;
// One month, fixed: the person cannot choose or change it. Only the service's own team can extend a store from the Console.
export const TRIAL_MONTHS = 1;
const RESERVED = new Set([
  'admin',
  'api',
  'www',
  'console',
  'support',
  'help',
  'mail',
  'store',
  'shop',
  'test',
]);

export const storesOf = (email) =>
  listCustomers().filter(
    (item) => item.createdByRole === 'member' && item.createdBy === String(email).toLowerCase(),
  );

// The set-up request for a free store: everything fixed here, so nothing a person types can switch on more than the plan.
export function freeStoreBody({ name, slug, preset, email, ownAddress = false }) {
  return {
    name,
    slug,
    preset: preset || 'general',
    adminEmail: email,
    ...FREE_LIMITS,
    months: TRIAL_MONTHS,
    live: true,
    publish: true,
    ownAddress,
  };
}

// Throws the plain message a person should read when they may not make another store.
export function assertMayCreate(email, supportText = '') {
  if (storesOf(email).length >= STORES_PER_MEMBER)
    throw new UserError(
      `A free account includes ${STORES_PER_MEMBER} store. To add more, please contact support${supportText}.`,
    );
}

// Said now, in the sign-up panel, not minutes later in a failed set-up. Never names the other store.
export function assertNameFree(slug, taken) {
  if (!/^[a-z][a-z0-9-]{1,30}$/.test(slug))
    throw new UserError(
      'Please use letters and numbers in your store name. It must start with a letter.',
    );
  if (taken.some((item) => item.slug === slug))
    throw new UserError('That store name is already taken. Please choose a different one.');
}

export function assertNameOk(slug) {
  if (RESERVED.has(slug))
    throw new UserError('Please choose a different store name; that one is kept for us.');
}

// Words that would tell people which services run the platform are replaced before a member reads a line.
export const plain = (text) =>
  String(text || '')
    .replace(
      /cloudflare|workers\.dev|wrangler|durable object|container|\bD1\b|\bR2\b|\bKV\b|\bworker\b/gi,
      'our platform',
    )
    .replace(/(our platform[\s,/]*){2,}/gi, 'our platform ');

// What the activity page shows for a task: a short plain title and what happened in order, never the technical log.
export const friendlyTitle = (title, status = 'done') => {
  if (/^remove /i.test(title))
    return status === 'done'
      ? `Your unfinished store “${title.slice(7)}” was removed`
      : `Removing your unfinished store “${title.slice(7)}”`;
  if (!/^set up /i.test(title)) return plain(title);
  const name = title.slice(7);
  if (status === 'running') return `Setting up your store “${name}”`;
  return status === 'done'
    ? `Your store “${name}” was set up`
    : `Your store “${name}” could not be set up`;
};

const secondsBetween = (from, to) =>
  Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000));

// What each line of the technical log means for an owner. Lines that match nothing are left out.
const WORDS = [
  [/creating the store's database/i, 'Creating your store’s database.'],
  [/photo storage created/i, 'Photo storage is ready.'],
  [/creating the tables/i, 'Preparing your store’s pages and tables.'],
  [/creating the admin account/i, 'Creating your admin account.'],
  [/recording the subscription/i, 'Starting your free month.'],
  [/publishing to cloudflare/i, 'Putting your store online.'],
  [
    /^published: https?:\/\/(\S+)/i,
    (match) =>
      /workers\.dev/i.test(match[1])
        ? 'Your store is published.'
        : `Your store is online at ${match[1]}.`,
  ],
  [
    /waiting for the new address/i,
    'Waiting for your store’s web address to come online. The first time takes a few minutes.',
  ],
  [/^live at https?:\/\/(\S+)/i, (match) => `Your store’s web address is ready: ${match[1]}.`],
  [
    /^saved and published\. https?:\/\/(\S+)/i,
    (match) =>
      `Your web address ${match[1]} is saved. It can take a few more minutes to start working.`,
  ],
  [
    /own address was not set up/i,
    'Your store is online, but its own web address is not ready yet. Contact support if it does not appear.',
  ],
  [/emailed to (\S+?)\.?$/i, (match) => `Your admin login was emailed to ${match[1]}.`],
];

// The stages of a set-up, in order, each with the log line that shows it has begun. A stage is finished when the next one begins.
const STAGES = [
  ['Creating your store’s database', /creating the store's database|setting up "/i],
  ['Preparing your store’s pages and tables', /creating the tables/i],
  ['Creating your admin account', /creating the admin account/i],
  ['Starting your free month', /recording the subscription/i],
  ['Putting your store online', /publishing to cloudflare/i],
  [
    'Giving your store its web address',
    /waiting for the new address|checking .* in your cloudflare/i,
  ],
  ['Emailing your admin login', /^done\.?$/i],
];

// Where a running set-up has got to: each stage as 'done', 'now' or 'next'. `finished` marks every stage done.
export const stagesOf = (lines, finished = false) => {
  let reached = -1;
  for (const line of lines) {
    const found = STAGES.findIndex(([, pattern]) => pattern.test(String(line).trim()));
    if (found > reached) reached = found;
  }
  return STAGES.map(([label], index) => ({
    label,
    state: finished || index < reached ? 'done' : index === reached ? 'now' : 'next',
  }));
};

// What happened, step by step, in words an owner understands. `lines` is the live log of a running task, or the saved one.
function story(item, lines) {
  const steps = [];
  for (const line of lines) {
    for (const [pattern, say] of WORDS) {
      const match = pattern.exec(String(line).trim());
      if (match) steps.push(typeof say === 'function' ? say(match) : say);
    }
  }
  if (/^remove /i.test(item.title || '')) {
    if (item.status === 'running') return ['Removing what was started.'];
    return item.status === 'done'
      ? ['What was started was removed.', 'You can create your store again.']
      : ['We could not remove it. Please contact support.'];
  }
  if (!/^set up /i.test(item.title || '')) {
    if (item.status === 'running') return ['Working on it.'];
    return item.status === 'done' ? ['Done.'] : ['This did not finish. Please contact support.'];
  }
  if (item.status === 'running') return [...steps, 'Still working. This takes about a minute.'];
  if (item.status !== 'done')
    return [
      ...steps,
      `We could not finish setting up your store${item.error ? `: ${plain(item.error)}` : '.'}`,
      'You can try again, or contact support.',
    ];
  return [...steps, 'Your store was created and your free month started.'];
}

// `liveLines(id)` gives the log of a task that is running right now, or nothing when this server is not running it.
export const activityOf = (email, liveLines = () => undefined) => {
  const mine = new Set(storesOf(email).map((item) => item.slug));
  return db
    .all('activity')
    .map((item) => item.value)
    .filter(
      (item) => (item.store && mine.has(item.store)) || item.by === String(email).toLowerCase(),
    )
    .map((item) => {
      const live = item.status === 'running' ? liveLines(item.id) : undefined;
      const lost = item.status === 'running' && !live; // saved as running, but nothing here is running it any more
      const view = lost ? { ...item, status: 'failed', error: 'It was interrupted' } : item;
      return {
        id: item.id,
        title: friendlyTitle(item.title || '', view.status),
        status: view.status === 'done' ? 'done' : view.status === 'running' ? 'running' : 'problem',
        at: item.startedAt,
        took: item.finishedAt ? secondsBetween(item.startedAt, item.finishedAt) : null,
        steps: story(view, live || String(item.log || '').split('\n')),
      };
    })
    .sort((left, right) => String(right.at).localeCompare(String(left.at)))
    .slice(0, 100);
};
