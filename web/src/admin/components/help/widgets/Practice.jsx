import { useEffect, useState } from 'react';
import { ALT, MOD } from '../../../lib/shortcuts.js';
import { Keys } from '../../keys/ShortcutGuide.jsx';

const TARGETS = [
  [
    'Open the command palette',
    ['Mod', 'K'],
    (error, match) => match && !error.altKey && error.code === 'KeyK',
  ],
  [
    'Open the shortcut list',
    ['Mod', '/'],
    (error, match) => match && !error.altKey && error.code === 'Slash',
  ],
  ['Go to Orders', ['Alt', 'O'], (error, match) => error.altKey && !match && error.code === 'KeyO'],
  [
    'Go to Products',
    ['Alt', 'P'],
    (error, match) => error.altKey && !match && error.code === 'KeyP',
  ],
  [
    'Go to Promotions',
    ['Alt', 'R'],
    (error, match) => error.altKey && !match && error.code === 'KeyR',
  ],
  [
    'New product / promotion / category',
    ['Alt', 'N'],
    (error, match) => error.altKey && !match && error.code === 'KeyN',
  ],
  [
    'Help for this page',
    ['Alt', 'H'],
    (error, match) => error.altKey && !match && error.code === 'KeyH',
  ],
  [
    'Jump to the search box',
    ['Alt', '/'],
    (error, match) => error.altKey && !match && error.code === 'Slash',
  ],
  [
    'Add a variant',
    ['Alt', 'V'],
    (error, match) => error.altKey && !match && error.code === 'KeyV',
  ],
  [
    'Save',
    ['Mod', 'S'],
    (event, match) => match && !event.shiftKey && !event.altKey && event.code === 'KeyS',
  ],
  [
    'Save and add another',
    ['Mod', 'Shift', 'S'],
    (event, match) => match && event.shiftKey && event.code === 'KeyS',
  ],
  [
    'Mark an order shipped',
    ['Alt', '3'],
    (error, match) => error.altKey && !match && error.code === 'Digit3',
  ],
];

// Listens in the capture phase and swallows the keys so nothing else reacts while practising.
export default function Practice() {
  const [done, setDone] = useState([]);
  const [last, setLast] = useState('');
  useEffect(() => {
    const onKey = (event) => {
      const match = event.ctrlKey || event.metaKey;
      const index = TARGETS.findIndex((target) => target[2](event, match));
      if (index < 0) return;
      event.preventDefault();
      event.stopPropagation();
      setDone((previousDone) =>
        previousDone.includes(index) ? previousDone : [...previousDone, index],
      );
      setLast(TARGETS[index][0]);
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);
  const all = done.length === TARGETS.length;
  return (
    <div className="wk-widget" role="group" aria-label="Shortcut practice">
      <div className="row between">
        <strong>
          {done.length} of {TARGETS.length}
        </strong>
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            setDone([]);
            setLast('');
          }}
        >
          Start again
        </button>
      </div>
      <div className="wk-progress" aria-hidden="true">
        <i style={{ width: `${(done.length / TARGETS.length) * 100}%` }} />
      </div>
      <p className="wk-live" aria-live="polite">
        {all
          ? '🎉 All done. You can now move around the admin without the mouse.'
          : last
            ? `✔ ${last}`
            : `Press any shortcut. ${MOD} is Ctrl on Windows, ⌘ on Mac; ${ALT} is Alt or ⌥.`}
      </p>
      <ul className="wk-practice">
        {TARGETS.map(([label, keys], index) => (
          <li key={label} className={done.includes(index) ? 'on' : ''}>
            <span aria-hidden="true">{done.includes(index) ? '✔' : '○'}</span>
            <span>{label}</span>
            <Keys keys={keys.map((key) => ({ Mod: MOD, Alt: ALT })[key] || key)} />
          </li>
        ))}
      </ul>
    </div>
  );
}
