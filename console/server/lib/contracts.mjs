// The contract of each store. It is signed (typed name = electronic signature) by every admin AND by the sales partner who
// brought the store in. The built-in wording can be replaced in Console → Contracts → Edit the contract.
import * as db from '../../../scripts/lib/db.mjs';
import { TeamError, hashText } from '../../../scripts/lib/team.mjs';
import * as rich from '../../../scripts/lib/richtext.mjs';
import { checkPhone } from '../../../scripts/lib/phone.mjs';

export const DEFAULT_CONTRACT = {
  title: 'Store service contract',
  text: `STORE SERVICE CONTRACT

Date: {date}
Store: {store}
Provided by: {company} (the Company)
Store owner: {owner_name}, CNIC/NTN {owner_id}, phone {owner_phone}, address {owner_address}
Sales partner who brought the store in: {sales_partner}

This contract is signed for the Company by every admin, and by the sales partner who brought this store in. By signing, each of them agrees to what is written below for this store.

1. The service. The Company sets up and runs the online store named above for the store owner, on the Company's platform: the shop, its admin screens, hosting, backups and support, within the limits and modules chosen for the store.

2. Package and monthly charge. The package for this store is made of these items, each worked out as its rate times its quantity: {package}. The monthly charge is the total of these items, which is {monthly_charge}. It is recorded here so that every signer knows what the store owner will be charged and how the figure was reached.

3. Commission. On top of the monthly charge, the Company takes a commission of {commission} of the store's sales made through the platform. The commission is worked out on the sales total shown in the store's orders, and is invoiced together with the monthly charge.

4. Start, trial and end. The contract starts on {start_date}. Trial: {trial}. The contract {end_date}.

5. Invoices and payment. The Company invoices the store owner each month. An invoice is due when it is sent and is paid through the ways the Company offers. While an invoice stays unpaid the Company may switch the store off, and the contract is then not in force until the invoice is paid.

6. What the admins agree. Each admin agrees, for the Company, that the Company will provide the service in clause 1, will charge only what clauses 2 and 3 say, will tell the store owner before it changes any charge, and will keep the store owner's data private and safe.

7. What the sales partner agrees. The sales partner agrees that they have explained these terms to the store owner as they are written here; that they will not promise the store owner anything that is not in this contract; that they will not take any payment for the store except through an invoice from the Company; and that they will pass on the store owner's requests to the Company honestly and without delay.

8. The store owner's data. The store, its products, orders and customers belong to the store owner. The Company and the sales partner use this data only to run, support and bill the store, and do not sell it or give it to anyone else except when the law requires it.

9. Confidentiality. Everyone who signs keeps the prices, commission and other terms of this contract private, and does not share the store owner's passwords or business information.

10. Changing the sales partner. The store can pass to another sales partner only through a handover that the admins, the sales partner who gives it up and the sales partner who receives it all agree to. This contract then stays as it is.

11. Ending the contract. The Company or the store owner may end the contract by giving 30 days' notice in writing, or at once if the other side seriously breaks it. The store owner may then collect their data, and the Company keeps it for 30 days after the end before deleting it. Amounts already due stay payable.

12. Responsibility. The Company does its best to keep the store available, but does not promise it will never stop. It is not responsible for losses that come from the store owner's own content, prices or orders, from payment or courier services run by others, or from events outside its control. Its responsibility to the store owner is limited to the monthly charges paid for the month in which the problem happened.

13. Signing. Typing a name when signing is an electronic signature that has the same effect as a signature on paper. This contract cannot be changed after everyone has signed. A change needs a new contract that everyone signs again.

14. Law. This contract follows the laws of Pakistan, and the courts of Pakistan decide any dispute that cannot be settled between the parties.`,
};
const word = (number, one, many) => `${number} ${number === 1 ? one : many}`;

export function template() {
  const text = db.get('contract_template', 'main');
  return text ? { ...text, custom: true } : { ...DEFAULT_CONTRACT, version: 1, custom: false };
}
// checks and cleans a contract's title and text: used for the default wording and for one store's own wording
export function cleanContract({ title, text }) {
  title = String(title || '')
    .trim()
    .slice(0, 140);
  text = rich.clean(String(text || ''));
  const letters = rich.toPlain(text).length;
  if (title.length < 3) throw new TeamError('Give the contract a title.');
  if (letters < 20) throw new TeamError('The contract text is empty.');
  if (letters > 60000 || text.length > 200000)
    throw new TeamError('The contract is too long (60,000 letters at most).');
  return { title, text };
}
export function saveTemplate(input) {
  const { title, text } = cleanContract(input);
  db.put('contract_template', 'main', {
    title,
    text,
    version: template().version + 1,
    savedAt: new Date().toISOString(),
  });
  return template();
}
// ---- the details filled in for each store: owner, charges and timeline ----------------------------------------------------
// How much may be typed in each field of the details form. The form reads these from the server, so both always agree.
export const TERMS_LIMITS = {
  ownerName: { min: 2, max: 80 },
  ownerPhone: { max: 20 },
  ownerId: { max: 15 },
  ownerAddress: { min: 5, max: 200 },
  items: 12,
  itemLabel: { min: 2, max: 60 },
  rate: { max: 10000000 }, // Rs. per unit per month
  qty: { max: 10000 },
  commission: { max: 100 },
  share: { max: 100 }, // % of what is left of the commission that goes to whoever brought the store in
  cost: { max: 10000000 }, // the company's own monthly cost of running this store
  trialDays: { max: 365 },
  startYearsBack: 1, // the start date may be this many years in the past, and this many ahead
  startYearsAhead: 2,
  contractYears: 10, // the longest contract
};
const LIM = TERMS_LIMITS;
export const money = (number, currency = 'Rs.') =>
  `${currency} ${Number(number).toLocaleString('en-US')}`;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (day, days) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const number = (value, label, { min = 0, max, whole = false } = {}) => {
  const text = String(value ?? '').trim();
  const out = Number(text);
  if (
    !text ||
    !Number.isFinite(out) ||
    out < min ||
    (max !== undefined && out > max) ||
    (whole && !Number.isInteger(out))
  )
    throw new TeamError(
      `${label} must be ${whole ? 'a whole number' : 'a number'}${max === undefined ? ` of ${min} or more` : ` from ${min} to ${max}`}.`,
    );
  return Math.round(out * 100) / 100;
};
// The CNIC (13 digits) or NTN (7 digits, or 7 and a check digit) as it is written in the contract.
const idOf = (value) => {
  const text = String(value || '').trim();
  const digits = text.replace(/[\s-]/g, '');
  if (/^\d{13}$/.test(digits)) return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits[12]}`;
  if (/^\d{7,8}$/.test(digits))
    return digits.length === 8 ? `${digits.slice(0, 7)}-${digits[7]}` : digits;
  throw new TeamError('Enter a CNIC (13 digits) or an NTN (7 digits).');
};
const line = (text, label, min, max) => {
  const out = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (out.length < min || out.length > max)
    throw new TeamError(`${label} must be ${min} to ${max} letters.`);
  return out;
};
const phoneOf = (value) => {
  try {
    return checkPhone(value);
  } catch (error) {
    throw new TeamError(error.message);
  }
};
// The items of a package (what the store pays each month), checked. Used by the contract form.
function cleanLines(list) {
  const lines = (Array.isArray(list) ? list : []).map((item, index) => {
    const label = line(
      item.label,
      `Package item ${index + 1}`,
      LIM.itemLabel.min,
      LIM.itemLabel.max,
    );
    const rate = number(item.rate, `The rate of "${label}"`, { max: LIM.rate.max });
    const qty = number(item.qty ?? 1, `The quantity of "${label}"`, {
      min: 1,
      max: LIM.qty.max,
      whole: true,
    });
    return { label, rate, qty, amount: Math.round(rate * qty * 100) / 100 };
  });
  if (lines.length > LIM.items)
    throw new TeamError(`A package can have ${LIM.items} items at most.`);
  return lines;
}
// Checks what was typed in the form and works out the monthly charge and the dates. Throws a plain message when something is wrong.
export function cleanTerms(input = {}, { currency = 'Rs.', now = new Date() } = {}) {
  const lines = cleanLines(input.package);
  const commission = number(input.commission || 0, 'The commission', { max: LIM.commission.max });
  const share = number(input.share || 0, 'The share for whoever brought the store in', {
    max: LIM.share.max,
  });
  const cost =
    Math.round(number(input.cost || 0, "The company's monthly cost", { max: LIM.cost.max }) * 100) /
    100;
  const monthly = Math.round(lines.reduce((sum, item) => sum + item.amount, 0) * 100) / 100;
  if (!monthly && !commission)
    throw new TeamError(
      'Add a package item or a commission: the contract has to charge something.',
    );
  const start = String(input.startDate || now.toISOString().slice(0, 10));
  if (!DAY.test(start) || Number.isNaN(Date.parse(start)))
    throw new TeamError('Enter the start date.');
  const yearsFrom = (years) => addDays(now.toISOString().slice(0, 10), Math.round(years * 365.25));
  if (start < yearsFrom(-LIM.startYearsBack) || start > yearsFrom(LIM.startYearsAhead))
    throw new TeamError(
      `The start date must be within ${LIM.startYearsBack} year back and ${LIM.startYearsAhead} years ahead.`,
    );
  const trialDays = number(input.trialDays || 0, 'The trial', {
    max: LIM.trialDays.max,
    whole: true,
  });
  const endDate = String(input.endDate || '');
  if (endDate && (!DAY.test(endDate) || Number.isNaN(Date.parse(endDate))))
    throw new TeamError('Enter the end date.');
  const trialEnds = trialDays ? addDays(start, trialDays) : '';
  if (endDate && endDate <= (trialEnds || start))
    throw new TeamError('The end date must be after the start and the trial.');
  if (endDate && endDate > addDays(start, Math.round(LIM.contractYears * 365.25)))
    throw new TeamError(`A contract can run ${LIM.contractYears} years at most.`);
  return {
    owner: {
      name: line(input.ownerName, "The store owner's name", LIM.ownerName.min, LIM.ownerName.max),
      phone: phoneOf(input.ownerPhone),
      id: idOf(input.ownerId),
      address: line(input.ownerAddress, 'The address', LIM.ownerAddress.min, LIM.ownerAddress.max),
    },
    commission,
    share, // internal: not part of the wording
    cost, // internal: not part of the wording
    package: lines,
    monthly,
    currency,
    startDate: start,
    trialDays,
    trialEnds,
    chargesFrom: trialEnds || start,
    endDate,
  };
}
// Who brought the store in, and so who the introducer's share of the commission goes to.
// A sales partner who brought it, else the admin it belongs to, else the company (nobody to share with).
export const broughtBy = (item) =>
  item.partner
    ? { kind: 'partner', email: item.partner }
    : item.holder
      ? { kind: 'admin', email: item.holder }
      : { kind: 'company', email: '' };

// The wording that each fill-in field becomes.
const fieldsOf = (terms) => {
  const { owner, currency } = terms;
  const piece = (item) =>
    `${item.label}: ${item.qty > 1 ? `${item.qty} × ${money(item.rate, currency)} = ` : ''}${money(item.amount, currency)}`;
  return {
    owner_name: owner.name,
    owner_phone: owner.phone,
    owner_id: owner.id,
    owner_address: owner.address,
    commission: `${terms.commission}%`,
    package: terms.package.length
      ? terms.package.map(piece).join('; ')
      : 'no fixed package, commission only',
    monthly_charge: terms.monthly
      ? `${money(terms.monthly, currency)} per month`
      : 'nothing (no monthly charge)',
    start_date: terms.startDate,
    trial: terms.trialDays
      ? `a trial of ${terms.trialDays} days, ending on ${terms.trialEnds}; the monthly charge starts on ${terms.chargesFrom}`
      : 'no trial; the monthly charge starts on the start date',
    end_date: terms.endDate
      ? `ends on ${terms.endDate}`
      : 'has no fixed end date and continues until it is ended as clause 11 says',
  };
};
export const render = (text, value) =>
  rich.fill(text, {
    store: value.store,
    company: value.company,
    sales_partner: value.partner || '(none: set up by an owner or admin)',
    date: value.date,
    ...(value.terms ? fieldsOf(value.terms) : {}),
  });

// Once EVERY party has signed, the wording is fixed for good: nobody (not even an admin) can replace or edit this contract.
// The moment is stamped (lockedAt), so someone who becomes an admin later does not unlock it. Pass `signers` for contracts that
// were completed before the stamp existed.
export const isLocked = (item, signers = null) =>
  !!item &&
  (!!item.lockedAt ||
    (!!signers && item.signatures.length > 0 && !progress(item, signers).waitingFor.length));

// Is the contract in force? It lasts while the store exists, is switched on and its payments are given.
//   exists   the store is still there        status   what the store reports ({ ok, managed, active }) or null if not known
//   unpaid   an invoice sent for the store has not been paid
// A contract that cannot tell (the store's status is not known) is treated as in force: it never ends on a guess.
export function standing(
  item,
  { exists = true, status = null, unpaid = false, notBuilt = '' } = {},
) {
  if (notBuilt)
    return {
      inForce: false,
      reason:
        notBuilt === 'building'
          ? 'The store is being set up now.'
          : 'The store is not set up yet. Its set-up starts as soon as everyone has signed.',
      final: false,
    };
  if (item.endedAt || !exists)
    return { inForce: false, reason: item.endedReason || 'The store was deleted.', final: true };
  if (status?.ok && status.managed && status.active === false)
    return {
      inForce: false,
      reason: 'The store is switched off: its subscription has ended or was not paid for.',
      final: false,
    };
  if (unpaid)
    return {
      inForce: false,
      reason: 'An invoice has not been paid.',
      final: false,
    };
  return { inForce: true, reason: '', final: false };
}
// The store was deleted: the contract stays on record, but it is over.
export const end = (item, reason, now = new Date()) => ({
  ...item,
  endedAt: now.toISOString(),
  endedReason: reason,
});

// A new contract for one store: a frozen copy of the wording as it stands now.
// `custom` marks wording written for this one store instead of the default wording.
export function build({
  store,
  slug,
  partner = '',
  company,
  tpl = template(),
  terms = null,
  custom = false,
  circle = null,
  holder = '',
  now = new Date(),
}) {
  const date = now.toISOString().slice(0, 10);
  const text = render(tpl.text, { store, company, partner, date, terms });
  return {
    slug,
    store,
    partner: String(partner).toLowerCase(),
    title: tpl.title,
    text,
    version: tpl.version,
    terms, // what was filled in for this store: owner, package, commission and timeline
    custom: !!custom,
    // admins who may see and sign a store an admin brought in (null: every admin, as for any other store)
    circle: circle ? [...new Set(circle.map((email) => String(email).toLowerCase()))] : null,
    holder: String(holder).toLowerCase(), // the admin the store belongs to: only they may invite another admin to it
    hash: hashText(`${tpl.title}\n${text}`),
    createdAt: now.toISOString(),
    signatures: [],
    previous: [],
    handover: null, // a change of sales partner that is waiting for signatures
    handovers: [], // the changes of sales partner that were completed
  };
}
// The admins that count for this store: all of them, or only its circle when an admin brought it in.
export const adminsOf = (item, approvers) =>
  approvers
    .map((approver) => approver.toLowerCase())
    .filter((approver) => !Array.isArray(item.circle) || item.circle.includes(approver));
// who has to sign: the sales partner who brought the store, and the admins of this store now
export const required = (item, approvers) => [
  ...new Set([...(item.partner ? [item.partner] : []), ...adminsOf(item, approvers)]),
];
export function progress(item, approvers) {
  const need = required(item, approvers);
  const signed = new Set(item.signatures.map((signature) => signature.email));
  return {
    need,
    waitingFor: need.filter((entry) => !signed.has(entry)),
    signed: need.filter((entry) => signed.has(entry)),
  };
}
export function sign(
  item,
  approvers,
  { email, name, ip = '', agent = '', via = 'app', now = new Date() },
) {
  email = String(email).toLowerCase();
  if (item.endedAt) throw new TeamError('This contract has ended, so it cannot be signed.');
  const currentProgress = progress(item, approvers);
  if (!currentProgress.need.includes(email))
    throw new TeamError('You are not one of the people who sign this contract.');
  if (item.signatures.some((signature) => signature.email === email))
    throw new TeamError('You already signed this contract.');
  const typed = String(name || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (typed.length < 3) throw new TeamError('Type your full name to sign.');
  const signed = {
    ...item,
    signatures: [
      ...item.signatures,
      {
        email,
        name: typed.slice(0, 120),
        at: now.toISOString(),
        ip: String(ip).slice(0, 64),
        agent: String(agent).slice(0, 200),
        via: via === 'email' ? 'email' : 'app',
        hash: item.hash,
        version: item.version,
      },
    ],
  };
  if (!progress(signed, approvers).waitingFor.length) signed.lockedAt = now.toISOString(); // everyone has signed: fixed for good
  return signed;
}
// ---- handing a store over to another sales partner ---------------------------------------------------------------------------------
// The contract stays as it is (a signed one is fixed for good). A handover is signed by every admin, by the sales partner
// who gets the store and by the sales partner who gives it up. If that person has left the system they cannot sign here, so an
// admin attaches their reply (the email in which they agree) as proof instead. When everyone has agreed the store changes hands.
const low = (error) => String(error || '').toLowerCase();
function handoverText({ store, company, from, to, note = '', contract, hash, date }) {
  return [
    `Change of sales partner for ${store}`,
    '',
    `Date: ${date}`,
    `Provided by: ${company}`,
    `Contract: ${contract} (fingerprint ${String(hash).slice(0, 16)})`,
    '',
    `Now with (sales partner): ${from || '(none)'}`,
    `Going to (sales partner): ${to}`,
    ...(note ? ['', `Note: ${note}`] : []),
    '',
    `The store, its customers and the contract above move from ${from || 'no sales partner'} to ${to}. The contract itself does not change.`,
    from
      ? `${from}: if you agree, open the signing link in the email we sent you and sign. Nothing else is needed.`
      : '',
  ]
    .filter((item, index, list) => item !== '' || list[index - 1] !== '')
    .join('\n');
}
const handoverNeed = (item, approvers) => {
  const { handover } = item;
  if (!handover) return [];
  return [
    ...new Set([
      ...(handover.from && !handover.proof ? [low(handover.from)] : []),
      low(handover.to),
      ...adminsOf(item, approvers),
    ]),
  ];
};
export function handoverProgress(item, approvers) {
  const need = handoverNeed(item, approvers);
  const signed = new Set((item.handover?.signatures || []).map((signature) => signature.email));
  return {
    need,
    waitingFor: need.filter((entry) => !signed.has(entry)),
    signed: need.filter((entry) => signed.has(entry)),
  };
}
export function proposeHandover(customer, { to, note = '', by, company, now = new Date() }) {
  to = low(to);
  if (customer.endedAt) throw new TeamError('This contract has ended.');
  if (customer.handover) throw new TeamError('A handover for this store is already waiting.');
  if (!to) throw new TeamError('Choose the sales partner who takes the store over.');
  if (to === low(customer.partner))
    throw new TeamError('That sales partner already has this store.');
  note = String(note || '')
    .trim()
    .slice(0, 1000);
  const text = handoverText({
    store: customer.store,
    company,
    from: customer.partner,
    to,
    note,
    contract: customer.title,
    hash: customer.hash,
    date: now.toISOString().slice(0, 10),
  });
  return {
    ...customer,
    handover: {
      id: hashText(`${customer.slug}${to}${now.toISOString()}`).slice(0, 12),
      from: low(customer.partner),
      to,
      note,
      text,
      hash: hashText(`${customer.hash}\n${text}`),
      createdBy: low(by),
      createdAt: now.toISOString(),
      signatures: [],
      proof: null,
    },
  };
}
// The notice can be emailed again only 6 hours after it was last sent (so nobody is emailed over and over).
const EMAIL_EVERY_MS = 6 * 60 * 60 * 1000;
export const emailedAt = (item) => item.handover?.emails?.at(-1)?.at || '';
export const nextEmailAt = (item) => {
  const last = emailedAt(item);
  return last ? new Date(new Date(last).getTime() + EMAIL_EVERY_MS).toISOString() : '';
};
export const canEmail = (item, now = new Date()) =>
  !nextEmailAt(item) || new Date(nextEmailAt(item)) <= now;
export function markEmailed(item, { to, by, now = new Date() }) {
  if (!item.handover) throw new TeamError('There is no handover waiting for this store.');
  const emails = [
    ...(item.handover.emails || []),
    { at: now.toISOString(), to: low(to), by: low(by) },
  ];
  return { ...item, handover: { ...item.handover, emails } };
}
export const cancelHandover = (item) => {
  if (!item.handover) throw new TeamError('There is no handover waiting for this store.');
  return { ...item, handover: null };
};
// everyone has agreed: the store changes hands
function finishHandover(item, now) {
  const { handover } = item;
  return {
    ...item,
    partner: handover.to,
    handover: null,
    handovers: [...(item.handovers || []), { ...handover, completedAt: now.toISOString() }],
  };
}
const settle = (item, approvers, now) =>
  handoverProgress(item, approvers).waitingFor.length ? item : finishHandover(item, now);
export function signHandover(
  item,
  approvers,
  { email, name, ip = '', agent = '', via = 'app', now = new Date() },
) {
  email = low(email);
  if (!item.handover) throw new TeamError('There is no handover waiting for this store.');
  if (!handoverProgress(item, approvers).need.includes(email))
    throw new TeamError('You are not one of the people who sign this handover.');
  if (item.handover.signatures.some((signature) => signature.email === email))
    throw new TeamError('You already signed this handover.');
  const typed = String(name || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (typed.length < 3) throw new TeamError('Type your full name to sign.');
  const next = {
    ...item,
    handover: {
      ...item.handover,
      signatures: [
        ...item.handover.signatures,
        {
          email,
          name: typed.slice(0, 120),
          at: now.toISOString(),
          ip: String(ip).slice(0, 64),
          agent: String(agent).slice(0, 200),
          via: via === 'email' ? 'email' : 'app',
          hash: item.handover.hash,
        },
      ],
    },
  };
  return settle(next, approvers, now);
}
// The sales partner who gives the store up has left, so an admin attaches the email in which they agree.
// `fromHasLeft` says whether that person is no longer a sales partner in the system: if they still are, they sign themselves.
export function attachProof(
  slug,
  approvers,
  { by, text, receivedOn = '', fileName = '', fromHasLeft = false, now = new Date() },
) {
  const { handover } = slug;
  if (!handover) throw new TeamError('There is no handover waiting for this store.');
  if (!handover.from) throw new TeamError('This store has no sales partner to give it up.');
  if (!fromHasLeft)
    throw new TeamError(
      `${handover.from} is still a sales partner in the system, so they sign the handover themselves.`,
    );
  text = String(text || '').trim();
  if (text.length < 30)
    throw new TeamError(
      'Paste the whole email in which they agree (who sent it, the date, what it says).',
    );
  if (text.length > 100000)
    throw new TeamError('That email is too long (100,000 letters at most).');
  const next = {
    ...slug,
    handover: {
      ...handover,
      proof: {
        text,
        textHash: hashText(text),
        receivedOn: String(receivedOn).slice(0, 40),
        fileName: String(fileName).slice(0, 200),
        by: low(by),
        at: now.toISOString(),
      },
    },
  };
  return settle(next, approvers, now);
}
export const document = (item, approvers) => {
  const currentProgress = progress(item, approvers);
  return [
    item.title,
    '='.repeat(Math.min(72, item.title.length)),
    '',
    rich.toPlain(item.text),
    '',
    '-'.repeat(72),
    `Signed by ${word(currentProgress.signed.length, 'person', 'people')} of ${currentProgress.need.length}:`,
    ...item.signatures.map(
      (signature) =>
        `  ${signature.name} <${signature.email}>  ${signature.at}  from ${signature.ip || 'unknown address'}`,
    ),
    ...currentProgress.waitingFor.map((entry) => `  (waiting for ${entry})`),
    `Contract fingerprint: ${item.hash}`,
    ...(item.handovers || []).flatMap((handover) => [
      '',
      `Handed over on ${handover.completedAt.slice(0, 10)}: ${handover.from || '(no sales partner)'} → ${handover.to}`,
      ...handover.signatures.map(
        (signature) => `  ${signature.name} <${signature.email}>  ${signature.at}`,
      ),
      ...(handover.proof
        ? [
            `  ${handover.from} agreed by email (attached by ${handover.proof.by} on ${handover.proof.at.slice(0, 10)}, fingerprint ${handover.proof.textHash.slice(0, 16)})`,
          ]
        : []),
    ]),
    '',
  ].join('\n');
};

// ---- storage ---------------------------------------------------------------------------------------------------------------
export const all = () => db.all('contract').map((item) => item.value);
// May this person see the store? Everyone, unless an admin brought it in: then only the admins of its circle and the owner.
export const circleAllows = (item, email, role) =>
  role === 'owner' ||
  !Array.isArray(item?.circle) ||
  item.circle.includes(String(email).toLowerCase());
// An admin accepted the invitation to this store: they now see it and sign its contract.
export const addToCircle = (item, email) => ({
  ...item,
  circle: [...new Set([...(item.circle || []), String(email).toLowerCase()])],
});
export const get = (slug) => db.get('contract', slug);
export const save = (customer) => (db.put('contract', customer.slug, customer), customer);
