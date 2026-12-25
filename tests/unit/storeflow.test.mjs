// The flow chart of a requested store: which box is done, in progress, not reached or stopped.
import assert from 'node:assert/strict';
import { boxesOf, handoverBoxesOf } from '../../console/server/lib/storeflow.mjs';

let count = 0;
const ok = (name, cond) => {
  assert.ok(cond, name);
  console.log(`  ok ${(count += 1)} ${name}`);
};
const states = (facts) => Object.fromEntries(boxesOf(facts).map((item) => [item.id, item.state]));
const base = {
  by: 'm@x.com',
  at: '2026-11-30T10:00:00Z',
  store: 'Zeta',
  approval: {
    status: 'pending',
    approved: [],
    rejected: [],
    waiting: ['a@x.com', 'b@x.com'],
    note: '',
  },
  contract: null,
  setup: 'none',
  live: { exists: false, isLive: false },
};
const signers = (flags) =>
  flags.map((signed, index) => ({
    who: `p${index}`,
    signed,
    at: signed ? '2026-11-30T11:00:00Z' : '',
    emailedAt: '',
  }));

let chart = states(base);
ok(
  'waiting for the admins: requested done, approval in progress, the rest not yet',
  chart.requested === 'done' &&
    chart.approval === 'now' &&
    chart.contract === 'todo' &&
    chart.setup === 'todo' &&
    chart.live === 'todo',
);

const approved = {
  ...base.approval,
  status: 'done',
  approved: [{ who: 'a@x.com' }, { who: 'b@x.com' }],
  waiting: [],
};
chart = states({
  ...base,
  approval: approved,
  contract: { people: signers([false, false, false]) },
});
ok(
  'approved and the contract sent: contract in progress',
  chart.approval === 'done' && chart.contract === 'now' && chart.setup === 'todo',
);
ok(
  'the contract box counts the signatures',
  boxesOf({ ...base, approval: approved, contract: { people: signers([true, false, false]) } })[2]
    .note === '1 of 3 signed',
);

chart = states({
  ...base,
  approval: approved,
  contract: { people: signers([true, true]) },
  setup: 'running',
});
ok(
  'everyone signed and the build runs: contract done, built in progress',
  chart.contract === 'done' && chart.setup === 'now' && chart.live === 'todo',
);

chart = states({
  ...base,
  approval: approved,
  contract: { people: signers([true, true]) },
  setup: 'failed',
});
ok('a failed build stops at "built"', chart.setup === 'bad');

chart = states({
  ...base,
  approval: approved,
  contract: { people: signers([true, true]) },
  live: { exists: true, isLive: true, active: true, expiresAt: '2027-01-01T00:00:00Z' },
});
ok(
  'built and online: everything is done',
  Object.values(chart).every((state) => state === 'done'),
);

chart = states({
  ...base,
  approval: approved,
  contract: { people: signers([true, true]) },
  live: { exists: true, isLive: false },
});
ok('a practice store is built but not yet live', chart.setup === 'done' && chart.live === 'now');

chart = states({
  ...base,
  approval: {
    ...base.approval,
    status: 'rejected',
    rejected: [{ who: 'a@x.com', note: 'no' }],
    waiting: [],
  },
});
ok(
  'a rejected request stops at the approval',
  chart.approval === 'bad' && chart.contract === 'todo',
);

chart = states({
  ...base,
  approval: { ...approved, status: 'failed', note: 'Email is not set up.' },
});
ok(
  'approved but the contract could not be made: the contract box is stopped',
  chart.approval === 'done' && chart.contract === 'bad',
);

chart = states({
  ...base,
  approval: approved,
  contract: { ended: true, endedReason: 'The store could not be set up', people: signers([true]) },
});
ok('an ended contract is stopped', chart.contract === 'bad');

chart = states({
  ...base,
  approval: approved,
  contract: { people: signers([true]) },
  live: { exists: true, isLive: true, active: false },
});
ok('a store switched off shows the live box as stopped', chart.live === 'bad');

// ---- handover (change of sales partner)
const handoverStates = (facts) =>
  Object.fromEntries(handoverBoxesOf(facts).map((item) => [item.id, item.state]));
const one = (who, signed = false, extra = {}) => ({ who, signed, at: signed ? 't' : '', ...extra });
const handover = {
  store: 'Acme',
  by: 'a@x.com',
  at: 't',
  from: one('old@x.com'),
  proof: null,
  to: one('new@x.com'),
  admins: [one('a@x.com'), one('b@x.com')],
};
let boxes = handoverStates(handover);
ok(
  'scenario A: the partner is still here, everyone waits to sign',
  boxes.proposed === 'done' &&
    boxes.outgoing === 'now' &&
    boxes.incoming === 'now' &&
    boxes.admins === 'now' &&
    boxes.handed === 'todo',
);
boxes = handoverStates({ ...handover, from: one('old@x.com', true) });
ok('scenario A: the partner signing completes their box', boxes.outgoing === 'done');
const left = { ...handover, from: one('old@x.com', false, { left: true }) };
const leftBoxes = handoverBoxesOf(left);
ok(
  'scenario B: a partner who left cannot sign, the box asks an admin to attach their email',
  leftBoxes[1].state === 'now' && /attaches the email/.test(leftBoxes[1].note),
);
const proof = { by: 'a@x.com', at: 't', receivedOn: '2026-11-28', fileName: 'agree.eml' };
const proved = handoverBoxesOf({ ...left, proof });
ok(
  'scenario B: attached proof marks their box done and says who attached it',
  proved[1].state === 'done' &&
    /dated 2026-11-28, attached by a@x.com/.test(proved[1].people[0].note),
);
boxes = handoverStates({ ...handover, from: null });
ok(
  'a store with no partner has no box for one',
  !('outgoing' in boxes) && boxes.incoming === 'now',
);
const everyone = {
  ...handover,
  from: one('old@x.com', true),
  to: one('new@x.com', true),
  admins: [one('a@x.com', true), one('b@x.com', true)],
};
ok(
  'everyone agreed but not yet finished: the last box says it is happening',
  handoverBoxesOf(everyone).at(-1).state === 'todo' &&
    /Happening now/.test(handoverBoxesOf(everyone).at(-1).note),
);
ok(
  'a finished handover is all done',
  Object.values(handoverStates({ ...everyone, completedAt: 't' })).every(
    (state) => state === 'done',
  ),
);
console.log(`storeflow: ${count} checks passed`);
