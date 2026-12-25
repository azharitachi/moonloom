import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../shared/components/ui/Icon.jsx';
import { useFeatures } from '../../shared/hooks/useSettings.js';
import { useAccess } from '../hooks/useAccess.jsx';
import { mayOpen } from './adminLinks.js';

const KEY = 'admin-setup';
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
};
const write = (value) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // private mode: the guide still works for this visit
  }
};

// Steps that match the store's switches. A step for something the store does not have is never listed.
// done: a number from the dashboard figures (counts), or null when only the person can say (they tick it themselves).
export function setupSteps(setup, features) {
  return [
    [
      'products',
      'Add your products',
      'Name, price, photos and stock',
      '/admin/products/new',
      setup.products > 0,
    ],
    [
      'categories',
      'Group them into categories',
      'So shoppers can browse',
      '/admin/categories',
      setup.categories > 0,
    ],
    ['look', 'Make it look like yours', 'Name, logo and colours', '/admin/appearance', null],
    [
      'delivery',
      'Set delivery and contact',
      'Fees, free delivery, returns, phone',
      '/admin/settings',
      null,
    ],
    features.payments && [
      'pay',
      'Choose how you get paid',
      'Cash, card, wallet',
      '/admin/payments',
      null,
    ],
    features.branches && [
      'branch',
      'Add your first branch',
      'Address, hours and who works there',
      '/admin/branches',
      setup.branches > 0,
    ],
    features.warehouses && [
      'warehouse',
      'Add a warehouse',
      'Where stock is kept before it reaches branches',
      '/admin/warehouses',
      setup.warehouses > 0,
    ],
    features.pos && [
      'till',
      'Add a cashier to the till',
      'A login and PIN for the counter',
      '/admin/pos',
      setup.cashiers > 0,
    ],
    features.team && [
      'team',
      'Invite your team',
      'Staff logins and what each may do',
      '/admin/team',
      setup.team > 0,
    ],
  ].filter(Boolean);
}

export default function SetupGuide({ setup }) {
  const features = useFeatures();
  const access = useAccess();
  const [state, setState] = useState(read);
  const steps = setupSteps(setup, { ...features, team: access.team })
    .filter(([, , , to]) => mayOpen(to.replace('/new', ''), access))
    .map(([id, title, hint, to, auto]) => ({
      id,
      title,
      hint,
      to,
      manual: auto === null,
      done: auto ?? !!state.done?.[id],
    }));
  const left = steps.filter((step) => !step.done).length;
  if (!steps.length || left === 0 || state.hidden) return null;
  const save = (next) => {
    setState(next);
    write(next);
  };
  const tick = (id) => save({ ...state, done: { ...state.done, [id]: !state.done?.[id] } });
  const next = steps.find((step) => !step.done);
  return (
    <section className="setup" aria-labelledby="setup-title" data-testid="setup-guide">
      <header>
        <div>
          <h2 id="setup-title">Set up your store</h2>
          <p>
            {steps.length - left} of {steps.length} done. Next: {next.title.toLowerCase()}.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => save({ ...state, hidden: true })}
        >
          Hide guide
        </button>
      </header>
      <div
        className="setup-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={steps.length - left}
      >
        <i style={{ width: `${((steps.length - left) / steps.length) * 100}%` }} />
      </div>
      <ol>
        {steps.map((step) => (
          <li key={step.id} className={step.done ? 'done' : step === next ? 'next' : ''}>
            <span className="setup-dot" aria-hidden="true">
              {step.done && <Icon name="check" />}
            </span>
            <Link to={step.to} className="setup-text">
              <b>{step.title}</b>
              <small>{step.hint}</small>
            </Link>
            {step.manual ? (
              <button type="button" className="setup-tick" onClick={() => tick(step.id)}>
                {step.done ? 'Undo' : 'Mark done'}
              </button>
            ) : step.done ? null : (
              <Link to={step.to} className="btn btn-sm">
                Open
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
