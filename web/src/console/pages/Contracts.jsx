import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { fmt, fmtDay } from '../lib/format.js';
import { pending, usePage } from '../lib/usePage.jsx';
import { isApprover, meta, refresh } from '../state/store.js';
import {
  BROUGHT,
  BroughtBy,
  askDetails,
  attachProof,
  editContractText,
  editStoreContract,
  makeContract,
  moneyOf,
  startHandover,
} from '../flows/contractFlows.jsx';
import { handoverFlowPanel } from '../flows/flowPanels.jsx';
import { InvitesBanner, inviteAdminPanel } from '../flows/invites.jsx';
import { Avatar, Filters, PAGE, ShowMore } from '../ui/Listing.jsx';
import { RichView } from '../ui/Rich.jsx';
import { SideHead, confirmBox, copyText, failBox } from '../ui/dialogs.jsx';
import { panel, toast } from '../ui/ui.js';

// Signed by every owner and admin, and by the sales partner who brought the store. The wording is edited here.

// What to tell the person after emailing signing links, including anyone who could not be emailed yet (see the 6 hour rule).
const sentMessage = ({ sent, problems }) => {
  const notSent = problems.length ? ` Not sent: ${problems.join(' ')}` : '';
  return `Signing email sent to ${sent} ${sent === 1 ? 'person' : 'people'}.${notSent}`;
};
// People who were emailed less than 6 hours ago cannot be emailed again yet.
const stillWaiting = (entries) =>
  entries.filter((entry) => entry.again && new Date(entry.again) > new Date());

function CopyButton({ text, label = 'Copy', className = 'btn' }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await copyText(text);
        setDone(true);
      }}
    >
      {done ? 'Copied ✓' : label}
    </button>
  );
}

// One line per person who has to sign: done with the time, or pending with when we last emailed them. An admin can email a
// pending person from here, but only after the 6 hours since the last email have passed.
function PersonRow({ person, emailLink, emailReady }) {
  const wait = stillWaiting([person]).length > 0;
  const named =
    person.email && person.email !== person.who ? `${person.who} (${person.email})` : person.who;
  let when = 'not emailed yet';
  if (person.emailedAt)
    when = wait
      ? `emailed ${fmt(person.emailedAt)}, again after ${fmt(person.again)}`
      : `emailed ${fmt(person.emailedAt)}`;
  return (
    <div
      className="small"
      style={{ display: 'flex', gap: 8, alignItems: 'center', lineHeight: 1.9 }}
    >
      <span style={{ flex: 1 }}>
        {person.signed ? '✓ ' : '… '}
        <b>{named}</b>
      </span>
      <span className="muted">{person.signed ? `signed ${fmt(person.at)}` : when}</span>
      {!person.signed && isApprover() && person.email ? (
        <button
          type="button"
          className="btn s"
          disabled={!emailReady || wait}
          title={
            wait ? `Emailed in the last 6 hours. Can be sent again after ${fmt(person.again)}.` : ''
          }
          onClick={emailLink(false, person.email)}
        >
          Email
        </button>
      ) : null}
    </div>
  );
}

// Who brought the store in and how its commission is shared, at the top of the contract.
function MoneySection({ item }) {
  const { terms } = item;
  const who = item.broughtBy;
  const currency = terms?.currency || 'Rs.';
  const share = who.kind === 'company' ? 0 : terms?.share || 0;
  const line = (label, value) => (
    <div className="row" style={{ justifyContent: 'space-between', gap: 12, padding: '4px 0' }}>
      <span className="muted">{label}</span>
      <span>{value}</span>
    </div>
  );
  return (
    <div className="card" style={{ marginBottom: 12 }} data-testid="contract-money">
      <b>Who brought this store in</b>
      <div style={{ margin: '6px 0' }}>
        <BroughtBy who={who} />
      </div>
      {terms ? (
        <div>
          {line('Commission', `${terms.commission}% of the store's sales`)}
          {isApprover() && terms.cost
            ? line('Company cost, taken off first', `${moneyOf(terms.cost, currency)} a month`)
            : null}
          {who.kind === 'company'
            ? line('Shared with', 'Nobody: the company keeps it')
            : line(`${who.name} gets`, `${share}% of what is left`)}
        </div>
      ) : (
        <div className="small muted">No commission details on this contract.</div>
      )}
    </div>
  );
}

function Emailed({ entry }) {
  return (
    <div className="small muted">
      {`Emailed to ${entry.who} on ${fmt(entry.at)}${
        stillWaiting([entry]).length ? `. Can be sent again after ${fmt(entry.again)}.` : ''
      }`}
    </div>
  );
}

// ---- handing a store over to another sales partner ----
// The contract does not change. Every admin, the sales partner who gets the store and the one who gives it up all agree.
// If the one who gives it up has left the system, an admin attaches their reply email as proof instead of their signature.
function HandoverSection({ item, slug, close, reopen }) {
  const { handover } = item;
  const admin = isApprover();
  const history = item.handovers.map((entry, number) => (
    // eslint-disable-next-line react/no-array-index-key
    <div className="small muted" key={number}>
      {`Handed over from ${entry.from || 'no sales partner'} to ${entry.to} on ${fmtDay(entry.at)}${
        entry.proof ? ' (their email is attached as proof)' : ''
      }. `}
      <a
        href="#"
        data-testid={`handover-flow-${number}`}
        onClick={(event) => {
          event.preventDefault();
          handoverFlowPanel(slug, number);
        }}
      >
        Show workflow
      </a>
    </div>
  ));
  if (!handover) return history.length ? <div style={{ marginBottom: 12 }}>{history}</div> : null;
  const emailLink = (all) => async () => {
    try {
      const out = await api('POST', `/api/contracts/${slug}/handover-send`, { all });
      close();
      toast(sentMessage(out.emailing));
      refresh();
    } catch (error) {
      await failBox(error);
    }
  };
  return (
    <div className="sign-box" style={{ marginBottom: 14 }} data-testid="handover-box">
      <div className="row" style={{ marginBottom: 6 }}>
        <h3
          style={{ margin: 0 }}
        >{`Handover: ${handover.from || 'no sales partner'} → ${handover.to}`}</h3>
        <span className="sp" />
        <button
          type="button"
          className="btn s"
          data-testid="handover-flow"
          onClick={() => handoverFlowPanel(slug)}
        >
          Show workflow
        </button>
      </div>
      {handover.note ? (
        <p className="small" style={{ margin: '0 0 8px' }}>
          {handover.note}
        </p>
      ) : null}
      <div className="small" style={{ lineHeight: 1.7, marginBottom: 10 }}>
        {handover.signatures.map((signature) => (
          <div key={signature.email}>
            ✓ <b>{signature.name}</b>
            {` (${signature.email}), ${fmt(signature.at)}`}
          </div>
        ))}
        {handover.proof ? (
          <div>
            {`✓ ${handover.from} agreed by email (attached by ${handover.proof.by}, ${fmt(handover.proof.at)}${
              handover.proof.receivedOn ? `, email dated ${handover.proof.receivedOn}` : ''
            }).`}
          </div>
        ) : null}
        {handover.waitingFor.map((entry) => (
          <div className="muted" key={entry}>
            … waiting for <b>{entry}</b>
          </div>
        ))}
      </div>
      <p className="small muted" style={{ margin: '0 0 10px' }}>
        The store changes hands when everyone above has agreed. The contract itself does not change.
      </p>
      <p className="small muted" style={{ margin: '0 0 8px' }}>
        Handovers are signed by email too: each person gets the notice and a link to sign.
      </p>
      {handover.emailed.map((entry) => (
        <Emailed entry={entry} key={entry.who + entry.at} />
      ))}
      {handover.canSign ? (
        <div className="sign-act">
          <button
            type="button"
            className="btn p"
            data-testid="email-sign"
            disabled={
              !handover.emailReady ||
              (!!handover.emailedMe && new Date(handover.emailedMe) > new Date())
            }
            onClick={emailLink(false)}
          >
            Email me the handover to sign
          </button>
        </div>
      ) : null}
      {admin && handover.waitingFor.length ? (
        <div className="sign-act">
          <button
            type="button"
            className="btn"
            data-testid="email-sign-all"
            disabled={
              !handover.emailReady ||
              (handover.emailed.length >= handover.waitingFor.length &&
                stillWaiting(handover.emailed).length >= handover.waitingFor.length)
            }
            onClick={emailLink(true)}
          >
            Email everyone who has not signed
          </button>
        </div>
      ) : null}
      {admin ? (
        <div
          className="row"
          style={{ justifyContent: 'flex-end', marginTop: 10, flexWrap: 'wrap' }}
        >
          {handover.fromEmail && handover.emailReady ? (
            <button
              type="button"
              className="btn"
              data-testid="handover-send"
              disabled={!!handover.canEmailAt && new Date(handover.canEmailAt) > new Date()}
              onClick={async () => {
                try {
                  await api('POST', `/api/contracts/${slug}/handover-email`);
                  toast(`Emailed to ${handover.fromEmail}.`);
                  reopen();
                } catch (error) {
                  await failBox(error);
                }
              }}
            >
              {`Email the notice to ${handover.fromEmail}`}
            </button>
          ) : null}
          <CopyButton
            label="Copy the notice and contract"
            text={`${handover.notice}\n\n${'-'.repeat(40)}\n\n${item.document}`}
          />
          {handover.fromHasLeft && !handover.proof ? (
            <button
              type="button"
              className="btn p"
              data-testid="attach-proof"
              onClick={() => {
                close();
                attachProof(slug, item.store, handover.fromEmail);
              }}
            >
              Attach their reply
            </button>
          ) : null}
          <button
            type="button"
            className="btn"
            onClick={async () => {
              if (
                await confirmBox(
                  'Cancel this handover?',
                  'The store stays with its sales partner. Signatures given for the handover are dropped.',
                  'Cancel handover',
                )
              ) {
                try {
                  await api('POST', `/api/contracts/${slug}/handover-cancel`);
                  close();
                  toast('Handover cancelled.');
                  refresh();
                } catch (error) {
                  await failBox(error);
                }
              }
            }}
          >
            Cancel the handover
          </button>
        </div>
      ) : null}
      {admin && handover.emailedAt ? (
        <p className="small muted" style={{ margin: '8px 0 0' }} data-testid="handover-sent">
          {`Emailed to ${handover.fromEmail} on ${fmt(handover.emailedAt)}.${
            new Date(handover.canEmailAt) > new Date()
              ? ` You can send it again after ${fmt(handover.canEmailAt)} (6 hours after the last email).`
              : ' You can send it again.'
          }`}
        </p>
      ) : null}
      {admin && !handover.emailReady && handover.fromEmail ? (
        <p className="small muted" style={{ margin: '8px 0 0' }}>
          To send the email from here, add your Resend key and business details under Setup →
          Billing and emails.
        </p>
      ) : null}
      {admin && handover.fromHasLeft && !handover.proof ? (
        <p className="small muted" style={{ margin: '8px 0 0' }}>
          {`${handover.fromEmail} is no longer in the system, so they cannot sign here. They can still sign: use “Email the notice” to send them their link. Attach a reply as proof only if they cannot use the link.`}
        </p>
      ) : null}
      {admin && handover.proof?.text ? (
        <details style={{ marginTop: 8 }}>
          <summary className="small">Show the email that was attached</summary>
          <pre className="small" style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>
            {handover.proof.text}
          </pre>
        </details>
      ) : null}
      {history}
    </div>
  );
}

function ContractView({ slug, item, close }) {
  const { pollMs } = { pollMs: meta.polling?.contractPanel || 15000 };
  const admin = isApprover();
  const closeRef = useRef(close);
  closeRef.current = close;
  // Signing happens in another tab (the email link). When this window is used again, or someone signs on their own device while
  // this panel is open, the panel shows the new picture.
  const reopen = () => closeRef.current('reopen');
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && reopen();
    window.addEventListener('focus', reopen);
    document.addEventListener('visibilitychange', onVisible);
    const watch = setInterval(async () => {
      try {
        const latest = (await api('GET', `/api/contracts/${slug}`)).contract;
        if (latest.signatures.length !== item.signatures.length) reopen();
      } catch {
        // a failed check is tried again at the next turn
      }
    }, pollMs);
    return () => {
      clearInterval(watch);
      window.removeEventListener('focus', reopen);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Signing is done from email: the link in the email opens the signing page.
  const emailLink =
    (all, to = '') =>
    async () => {
      try {
        const out = await api('POST', `/api/contracts/${slug}/send`, to ? { to } : { all });
        close();
        toast(sentMessage(out.emailing));
        refresh();
      } catch (error) {
        await failBox(error);
      }
    };
  const allWaiting = stillWaiting(item.emailed).length >= item.waitingFor.length;
  let force = null;
  if (item.inForce)
    force = (
      <div className="small muted">
        In force while the store exists, is switched on and has no unpaid invoice.
      </div>
    );
  else
    force = (
      <div className={`notice ${item.endedAt ? 'bad' : 'warn'}`}>
        {(item.endedAt
          ? 'This contract has ended. '
          : 'This contract is not in force right now. ') +
          item.notInForceBecause +
          (item.endedAt
            ? ''
            : ' It is in force again when the store is switched on and the invoice is paid.')}
      </div>
    );
  return (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>{item.store}</h2>
        <span className={`pill ${item.complete ? 'ok' : 'soon'}`}>
          {item.complete ? 'Signed by everyone' : 'Not fully signed'}
        </span>
      </SideHead>
      {item.waitingSetup ? (
        <div className="notice warn">
          This store is not set up yet. Its set-up starts by itself as soon as everyone has signed.
          {admin ? (
            <button
              type="button"
              className="btn s d"
              style={{ marginLeft: 10 }}
              data-testid="cancel-setup"
              onClick={async () => {
                if (
                  await confirmBox(
                    `Withdraw ${item.store}?`,
                    'The request and its contract are deleted and the store is never set up. Nothing was built yet.',
                    'Withdraw',
                    true,
                  )
                ) {
                  try {
                    await api('POST', `/api/contracts/${slug}/cancel-setup`, {});
                    close();
                    toast('Withdrawn.');
                    refresh();
                  } catch (error) {
                    await failBox(error);
                  }
                }
              }}
            >
              Withdraw this store
            </button>
          ) : null}
        </div>
      ) : (
        force
      )}
      {item.locked ? (
        <div className="small muted">
          Signed by everyone: the wording is fixed and cannot be changed or replaced by anyone.
        </div>
      ) : (
        <div className="small muted">The wording becomes fixed once everyone has signed.</div>
      )}
      {item.custom ? (
        <div className="small muted">This contract was written for this store.</div>
      ) : null}
      <MoneySection item={item} />
      <HandoverSection item={item} slug={slug} close={close} reopen={reopen} />
      <h3 style={{ margin: '0 0 6px' }}>{item.title}</h3>
      <RichView text={item.text} />
      <div style={{ marginBottom: 12 }}>
        <div
          style={{ fontWeight: 700, marginBottom: 6 }}
        >{`${item.signatures.length} of ${item.needed} signed`}</div>
        {item.people.map((person) => (
          <PersonRow
            person={person}
            emailLink={emailLink}
            emailReady={item.emailReady}
            key={person.email || person.who}
          />
        ))}
      </div>
      {item.mySignature && !item.complete ? (
        <div className="small muted" style={{ marginBottom: 8 }}>
          {`You signed this on ${fmt(item.mySignature)}. This page is read only for you.`}
        </div>
      ) : null}
      {!item.complete && (item.canSign || (admin && item.waitingFor.length)) ? (
        <div className="sign-box">
          <p style={{ margin: '0 0 8px' }}>
            Contracts are signed by email. We email the full contract and a link. Open the link,
            type your full name and sign. The signed copy is emailed back to you and to us.
          </p>
          {item.emailed.map((entry) => (
            <Emailed entry={entry} key={entry.who + entry.at} />
          ))}
          <div className="sign-act">
            {item.canSign ? (
              <button
                type="button"
                className="btn p"
                data-testid="email-sign"
                disabled={
                  !item.emailReady || stillWaiting([{ again: item.myNextEmailAt }]).length > 0
                }
                onClick={emailLink(false)}
              >
                Email me the contract to sign
              </button>
            ) : null}
            {admin && item.waitingFor.length ? (
              <button
                type="button"
                className="btn"
                data-testid="email-sign-all"
                disabled={!item.emailReady || allWaiting}
                title={allWaiting ? 'Everyone still pending was emailed in the last 6 hours.' : ''}
                onClick={emailLink(true)}
              >
                Email everyone who has not signed
              </button>
            ) : null}
          </div>
          {item.emailReady ? null : (
            <p className="small muted" style={{ margin: '8px 0 0' }}>
              Email is not set up. Add your business details and Resend key under Setup → Billing
              and emails.
            </p>
          )}
        </div>
      ) : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        {admin && !item.locked && !item.endedAt ? (
          <button
            type="button"
            className="btn"
            data-testid="edit-store-contract"
            onClick={() => {
              close();
              askDetails(slug, item.store, item.terms, (terms) =>
                editStoreContract(
                  slug,
                  item.store,
                  { title: item.title, text: item.text },
                  true,
                  terms,
                ),
              );
            }}
          >
            Edit for this store
          </button>
        ) : null}
        {admin && !item.locked && !item.endedAt ? (
          <button
            type="button"
            className="btn"
            onClick={async () => {
              if (
                await confirmBox(
                  'Make a new contract?',
                  'The signatures on this one are kept in its history, but everyone must sign the new contract again.',
                  'Make new contract',
                )
              ) {
                close();
                askDetails(slug, item.store, item.terms, (terms) =>
                  makeContract(slug, true, null, terms),
                );
              }
            }}
          >
            Remake from the standard wording
          </button>
        ) : null}
        {item.canInvite ? (
          <button
            type="button"
            className="btn"
            data-testid="invite-admin"
            onClick={() => {
              close();
              inviteAdminPanel(slug, item.store, item.admins || []);
            }}
          >
            Invite another admin
          </button>
        ) : null}
        {admin && item.partner && !item.handover && !item.endedAt ? (
          <button
            type="button"
            className="btn"
            data-testid="start-handover"
            onClick={() => {
              close();
              startHandover(slug, item.store, item.partner);
            }}
          >
            Hand over to another sales partner
          </button>
        ) : null}
        <CopyButton text={item.document} />
        <button type="button" className="btn" onClick={() => window.print()}>
          Print
        </button>
        <button type="button" className="btn p" onClick={() => close()}>
          Close
        </button>
      </div>
    </>
  );
}

async function contractPanel(slug) {
  for (;;) {
    const { contract } = await api('GET', `/api/contracts/${slug}`);

    const result = await panel((close) => (
      <ContractView slug={slug} item={contract} close={close} />
    ));
    if (result !== 'reopen') return;
  }
}

const GROUPS = [
  ['all', 'All'],
  ['mine', 'Waiting for you'],
  ['others', 'Waiting for signatures'],
  ['force', 'In force'],
  ['off', 'Not in force', 'bad'],
  ['none', 'No contract yet', 'bad'],
];
const IN = {
  mine: (item) => item.kind === 'contract' && !item.complete && item.canSign,
  others: (item) => item.kind === 'contract' && !item.complete && !item.canSign,
  force: (item) => item.kind === 'contract' && item.inForce,
  off: (item) => item.kind === 'contract' && !item.inForce,
  none: (item) => item.kind === 'missing',
  all: () => true,
};
// which stores come first: what needs this person, then what waits on others, then stores with no contract, then the rest
const RANK = (item) => (item.kind === 'missing' ? 2 : IN.mine(item) ? 0 : item.complete ? 3 : 1);

// one dot for each person who must sign; filled once they have
function Signed({ item }) {
  const done = item.signatures.length;
  return (
    <div className="ct-sign" title={`${done} of ${item.needed} signed`}>
      <span className="ct-dots" aria-hidden="true">
        {Array.from({ length: item.needed }, (_, index) => (
          <i key={index} className={index < done ? 'on' : ''} />
        ))}
      </span>
      <span className="small muted">{`${done} of ${item.needed}`}</span>
    </div>
  );
}

export default function Contracts() {
  const admin = isApprover();
  const [group, setGroup] = useState('all');
  const [find, setFind] = useState('');
  const [shown, setShown] = useState(PAGE);
  // signing happens on the signer's own device: look again every so often so this list never shows an old picture
  const state = usePage(() => api('GET', '/api/contracts'));
  useEffect(() => {
    const again = () => {
      if (document.querySelector('dialog[open]')) return; // a panel is open and reloads itself
      refresh();
    };
    window.addEventListener('focus', again);
    const timer = setInterval(again, meta.polling?.contracts || 20000);
    return () => {
      window.removeEventListener('focus', again);
      clearInterval(timer);
    };
  }, []);
  const wait = pending(state);
  if (wait) return wait;
  const { data } = state;
  const all = [
    ...data.contracts.map((contract) => ({ ...contract, kind: 'contract', name: contract.store })),
    ...(admin ? data.missing : []).map((item) => ({ ...item, kind: 'missing' })),
  ].sort((one, two) => RANK(one) - RANK(two));
  const counts = Object.fromEntries(GROUPS.map(([key]) => [key, all.filter(IN[key]).length]));
  const word = find.trim().toLowerCase();
  const rows = all.filter(
    (item) =>
      IN[group](item) &&
      (!word || `${item.name} ${item.broughtBy?.name || ''}`.toLowerCase().includes(word)),
  );
  const make = (item) =>
    askDetails(
      item.slug,
      item.name,
      null,
      (terms) => makeContract(item.slug, false, null, terms),
      item.broughtBy,
    );
  const custom = (item) =>
    askDetails(
      item.slug,
      item.name,
      null,
      (terms) => editStoreContract(item.slug, item.name, data.template, false, terms),
      item.broughtBy,
    );
  return (
    <>
      <div className="head">
        <div>
          <h1>Contracts</h1>
          <p className="lead">
            {admin
              ? 'Each store has a contract. It uses the standard wording unless you write a custom contract for that store. Every admin signs it, and so does the sales partner who brought the store.'
              : 'The contracts of the stores you brought in. Open one to read and sign it.'}
          </p>
        </div>
        <span className="sp" />
        {admin ? (
          <button type="button" className="btn p" onClick={() => editContractText(data.template)}>
            Edit the contract
          </button>
        ) : null}
      </div>
      {admin ? <InvitesBanner /> : null}
      <div className="card bl-card" data-testid="contract-list">
        <Filters
          groups={GROUPS.filter(([key]) => admin || key !== 'none')}
          counts={counts}
          active={group}
          onPick={(key) => {
            setGroup(key);
            setShown(PAGE);
          }}
          find={find}
          onFind={(value) => {
            setFind(value);
            setShown(PAGE);
          }}
          placeholder="Find a store or person"
          label="Contracts"
        />
        {rows.length ? (
          <div>
            <div className="ct-row ct-head" aria-hidden="true">
              <span />
              <span>Store</span>
              <span>Signed</span>
              <span>Status</span>
              <span />
            </div>
            {rows.slice(0, shown).map((item) => {
              const missing = item.kind === 'missing';
              const by = item.broughtBy;
              const sub = `Brought in by ${by.name ? `${by.name}, ` : ''}${BROUGHT[by.kind].toLowerCase()}`;
              const state = missing
                ? ['bad', 'No contract yet']
                : item.complete
                  ? item.inForce
                    ? ['ok', 'In force']
                    : ['bad', item.endedAt ? 'Ended' : 'Signed, not in force']
                  : item.canSign
                    ? ['soon', 'Waiting for you']
                    : ['soon', 'Waiting for signatures'];
              return (
                <div
                  className={`ct-row${missing ? '' : ' click'}`}
                  key={item.slug}
                  data-testid="contract-row"
                  onClick={missing ? undefined : () => contractPanel(item.slug)}
                >
                  <Avatar
                    name={item.name}
                    tone={
                      missing
                        ? 'bad'
                        : item.complete && item.inForce
                          ? 'ok'
                          : item.canSign
                            ? 'soon'
                            : 'info'
                    }
                  />
                  <div className="ls-main">
                    <b>
                      {item.name}
                      {item.custom ? <span className="pill ct-tag">Custom</span> : null}
                    </b>
                    <span className="muted small">
                      {item.handover ? `${sub}, handing over to ${item.handover.to}` : sub}
                    </span>
                  </div>
                  {missing ? (
                    <span className="ct-sign muted small">Not made yet</span>
                  ) : (
                    <Signed item={item} />
                  )}
                  <div className="ct-pills">
                    <span
                      className={`pill ${state[0]}`}
                      title={
                        missing
                          ? undefined
                          : item.notInForceBecause ||
                            'In force while the store exists, is switched on and has no unpaid invoice.'
                      }
                    >
                      {state[1]}
                    </span>
                  </div>
                  <div className="ct-act">
                    {missing ? (
                      <>
                        <button
                          type="button"
                          className="btn s"
                          data-testid={`custom-contract-${item.slug}`}
                          onClick={() => custom(item)}
                        >
                          Custom wording
                        </button>
                        <button
                          type="button"
                          className="btn s p"
                          data-testid={`make-contract-${item.slug}`}
                          onClick={() => make(item)}
                        >
                          Make contract
                        </button>
                      </>
                    ) : (
                      <button type="button" className={`btn s${item.canSign ? ' p' : ''}`}>
                        {item.canSign ? 'Read and sign' : 'Read only'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            <ShowMore left={rows.length - shown} onMore={() => setShown(shown + PAGE)} />
          </div>
        ) : (
          <p className="muted" style={{ margin: 16 }}>
            {word
              ? 'No contract matches that.'
              : 'Nothing here. A contract is made for every store you set up.'}
          </p>
        )}
      </div>
    </>
  );
}
