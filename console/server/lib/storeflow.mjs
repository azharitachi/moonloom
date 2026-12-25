// The road of a requested store, from the request to "live": the boxes of the flow chart and the state of each one.
// A box is done, now (in progress), todo (not reached yet) or bad (stopped). Pure, so it is tested without a Console.
const box = (id, title, state, people = [], note = '') => ({ id, title, state, people, note });
const person = (who, state, at = '', note = '') => ({ who, state, at, note });

// facts: { by, at, store, approval: { status, approved, rejected, waiting, note }, contract, setup, live }
//   approved / rejected: [{ who, at, note }], waiting: [who]
//   contract: null | { ended, endedReason, people: [{ who, signed, at, emailedAt }] }
//   setup: 'none' | 'running' | 'done' | 'failed' (with setupError)
//   live: { exists, isLive, active, expiresAt }
export function boxesOf(facts) {
  const { approval, contract, live } = facts;
  const rejected = ['rejected', 'cancelled'].includes(approval.status);
  const approvedAll =
    !rejected &&
    !approval.waiting.length &&
    ['approved', 'running', 'done', 'failed'].includes(approval.status);

  const requested = box(
    'requested',
    'Requested',
    'done',
    [person(facts.by, 'done', facts.at)],
    facts.store,
  );

  const approvalBox = box(
    'approval',
    'Approved by the admins',
    rejected ? 'bad' : approvedAll ? 'done' : 'now',
    [
      ...approval.approved.map((vote) => person(vote.who, 'done', vote.at)),
      ...approval.rejected.map((vote) => person(vote.who, 'bad', vote.at, vote.note)),
      ...approval.waiting.map((who) => person(who, 'todo')),
    ],
    rejected
      ? approval.status === 'cancelled'
        ? 'Cancelled by the requester.'
        : 'An admin rejected it.'
      : '',
  );

  const signed = contract ? contract.people.filter((one) => one.signed).length : 0;
  const everyoneSigned = !!contract && !contract.ended && signed === contract.people.length;
  let contractState = 'todo';
  let contractNote = '';
  if (approvedAll && !contract) {
    contractState = approval.status === 'failed' ? 'bad' : 'todo';
    contractNote = approval.status === 'failed' ? approval.note : 'The contract is being made.';
  } else if (contract?.ended) {
    contractState = 'bad';
    contractNote = contract.endedReason || 'The contract ended.';
  } else if (contract) {
    contractState = everyoneSigned ? 'done' : 'now';
    contractNote = `${signed} of ${contract.people.length} signed`;
  }
  const contractBox = box(
    'contract',
    'Contract signed',
    contractState,
    (contract?.people || []).map((one) =>
      person(
        one.who,
        one.signed ? 'done' : 'todo',
        one.signed ? one.at : one.emailedAt,
        one.signed ? '' : one.emailedAt ? 'emailed' : 'not emailed yet',
      ),
    ),
    contractNote,
  );

  let setupState = 'todo';
  if (live.exists || facts.setup === 'done') setupState = 'done';
  else if (facts.setup === 'running') setupState = 'now';
  else if (facts.setup === 'failed') setupState = 'bad';
  const setupBox = box(
    'setup',
    'Store built',
    setupState,
    [],
    facts.setup === 'failed'
      ? facts.setupError || 'The set-up failed.'
      : setupState === 'now'
        ? 'Being built now.'
        : '',
  );

  let liveState = 'todo';
  let liveNote = '';
  if (live.exists && live.isLive) {
    liveState = live.active === false ? 'bad' : 'done';
    liveNote =
      live.active === false
        ? 'Switched off: the subscription ended.'
        : live.expiresAt
          ? `Live until ${live.expiresAt.slice(0, 10)}`
          : 'Live';
  } else if (live.exists) {
    liveState = 'now';
    liveNote = 'A practice store on this computer. Make it live when ready.';
  }
  const liveBox = box('live', 'Live', liveState, [], liveNote);

  return [requested, approvalBox, contractBox, setupBox, liveBox];
}

// ---- the road of a change of sales partner ----------------------------------------------------------------------------------------
// The store changes hands when the partner who gives it up, the partner who takes it and every admin have agreed.
// facts: { store, by, at, note, completedAt,
//   from: null | { who, signed, at, emailedAt, left }   the partner who gives the store up (null: the store has none)
//   proof: null | { by, at, receivedOn, fileName }       their reply attached by an admin, when they have left
//   to: { who, signed, at, emailedAt }, admins: [{ who, signed, at, emailedAt }] }
const signer = (one) =>
  person(
    one.who,
    one.signed ? 'done' : 'todo',
    one.signed ? one.at : one.emailedAt,
    one.signed ? '' : one.emailedAt ? 'emailed' : 'not emailed yet',
  );
export function handoverBoxesOf(facts) {
  const { from, proof, to, admins } = facts;
  const proposed = box(
    'proposed',
    'Handover proposed',
    'done',
    [person(facts.by, 'done', facts.at)],
    `${facts.store}: ${from ? from.who : 'no sales partner'} → ${to.who}${facts.note ? `. ${facts.note}` : ''}`,
  );

  let outgoing = null;
  if (from) {
    let state = 'now';
    let note = '';
    let people = [signer(from)];
    if (proof) {
      state = 'done';
      people = [
        person(
          from.who,
          'done',
          proof.at,
          `agreed by email${proof.receivedOn ? ` dated ${proof.receivedOn}` : ''}, attached by ${proof.by}`,
        ),
      ];
    } else if (from.signed) state = 'done';
    else if (from.left)
      note = `${from.who} has left, so they cannot sign. An admin attaches the email in which they agree.`;
    else note = `${from.who} signs from the email we sent.`;
    outgoing = box('outgoing', 'Partner giving the store up agrees', state, people, note);
  }

  const incoming = box('incoming', 'Partner taking the store agrees', to.signed ? 'done' : 'now', [
    signer(to),
  ]);
  const doneAdmins = admins.filter((one) => one.signed).length;
  const adminBox = box(
    'admins',
    'Admins sign',
    doneAdmins === admins.length ? 'done' : 'now',
    admins.map(signer),
    `${doneAdmins} of ${admins.length} signed`,
  );
  const everyone = [outgoing, incoming, adminBox]
    .filter(Boolean)
    .every((one) => one.state === 'done');
  const finished = !!facts.completedAt;
  const final = box(
    'handed',
    'Store changes hands',
    finished ? 'done' : 'todo',
    [],
    finished
      ? `${to.who} is now the sales partner.`
      : everyone
        ? 'Happening now.'
        : 'Happens when all of the above have agreed.',
  );
  return [proposed, outgoing, incoming, adminBox, final].filter(Boolean);
}
