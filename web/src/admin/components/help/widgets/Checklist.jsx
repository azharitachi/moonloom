import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../../../shared/components/ui/Icon.jsx';

const KEY = 'moonloom.help.checklist';
const ITEMS = [
  [
    'look',
    'Choose a look and name your store',
    '/admin/appearance',
    'Appearance → Template, then Brand & wording.',
  ],
  [
    'settings',
    'Set delivery fee, free-delivery amount and WhatsApp',
    '/admin/settings',
    'Settings.',
  ],
  ['categories', 'Create your categories', '/admin/categories', 'The groups shoppers browse by.'],
  [
    'filters',
    'Define sizes, colours and any filters',
    '/admin/filters',
    'Variants pick sizes and colours from here.',
  ],
  [
    'products',
    'Add your products (or import them)',
    '/admin/products/new',
    'One at a time, or many from Excel.',
  ],
  [
    'costs',
    'Add purchase prices so profit is real',
    '/admin/help/purchase-price-profit',
    'Optional but powerful.',
  ],
  ['promo', 'Create a first promotion or coupon code', '/admin/promotions/new', 'Optional.'],
  ['emails', 'Switch on customer emails', '/admin/email', 'Needs a sending key; optional.'],
  ['test', 'Make a test sale', '/admin/help/first-sale', 'Five minutes; shows the whole flow.'],
  [
    'keys',
    'Learn the keyboard shortcuts',
    '/admin/help/keyboard-practice',
    'Huge time-saver for data entry.',
  ],
];

export default function Checklist() {
  const [done, setDone] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || '[]');
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(done));
    } catch {
      /* private mode */
    }
  }, [done]);
  const toggle = (id) =>
    setDone((previousDone) =>
      previousDone.includes(id)
        ? previousDone.filter((item) => item !== id)
        : [...previousDone, id],
    );
  const pct = Math.round((done.length / ITEMS.length) * 100);
  return (
    <div className="wk-check">
      <div
        className="wk-progress"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin="0"
        aria-valuemax="100"
        aria-label="Setup progress"
      >
        <i style={{ width: `${pct}%` }} />
      </div>
      <p className="muted">
        {done.length} of {ITEMS.length} done
        {done.length === ITEMS.length ? ' 🎉 You are ready to sell.' : ''}
      </p>
      <ul>
        {ITEMS.map(([id, label, to, hint]) => (
          <li key={id} className={done.includes(id) ? 'on' : ''}>
            <label>
              <input type="checkbox" checked={done.includes(id)} onChange={() => toggle(id)} />
              <span>
                <b>{label}</b>
                <small>{hint}</small>
              </span>
            </label>
            <Link to={to} className="btn btn-ghost btn-sm">
              Go <Icon name="right" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
