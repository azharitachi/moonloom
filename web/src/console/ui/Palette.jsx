import React, { useEffect, useRef, useState } from 'react';
import { go } from '../lib/usePage.jsx';
import { isMac } from '../lib/format.js';
import { appState, statusOf, useStore } from '../state/store.js';
import { storeCommands, updateAllFlow } from '../flows/storeFlows.jsx';
import { invoiceForm } from '../pages/Billing.jsx';
import Moon from './Moon.jsx';
import { closeMenu } from './ui.js';

// "Do anything" (Ctrl K): type a store name or an action. A tiny open/close signal lets the sidebar button and the phone's
// search button open it from anywhere.
const listeners = new Set();
export const openPalette = () => listeners.forEach((fn) => fn(true));
export const togglePalette = () => listeners.forEach((fn) => fn('toggle'));

function palItems(query) {
  const items = [
    { label: 'Go to Overview', run: () => go('') },
    { label: 'Add a store', run: () => go('add') },
    { label: 'Side by side view', run: () => go('view') },
    { label: 'Billing: invoices and receipts', run: () => go('billing') },
    { label: 'Commissions: who gets what', run: () => go('commissions') },
    { label: 'New invoice', run: () => invoiceForm('', () => go('billing')) },
    { label: 'Setup', run: () => go('setup') },
    { label: 'Update all stores', run: updateAllFlow },
  ];
  for (const customer of appState.customers)
    for (const cmd of storeCommands(customer, true))
      items.push({ label: cmd.label, store: customer.name, run: cmd.run });
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return items
    .filter((it) =>
      terms.every((term) => `${it.label} ${it.store || ''}`.toLowerCase().includes(term)),
    )
    .slice(0, 40);
}

export default function Palette() {
  useStore();
  const [on, setOn] = useState(false);
  const [text, setText] = useState('');
  const [index, setIndex] = useState(0);
  const input = useRef(null);
  const list = useRef(null);
  const items = on ? palItems(text) : [];

  const open = () => {
    setText('');
    setIndex(0);
    setOn(true);
  };
  useEffect(() => {
    const handle = (value) => (value === 'toggle' ? setOn((was) => !was) : open());
    listeners.add(handle);
    return () => listeners.delete(handle);
  }, []);
  useEffect(() => {
    if (on) input.current?.focus();
  }, [on]);
  useEffect(() => {
    list.current?.querySelector('.it.on')?.scrollIntoView({ block: 'nearest' });
  }, [index, on]);
  useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOn((was) => {
          if (!was) {
            setText('');
            setIndex(0);
          }
          return !was;
        });
        return;
      }
      if (event.key === 'Escape') {
        setOn(false);
        closeMenu();
      }
      if (
        event.key === '/' &&
        !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) &&
        document.getElementById('q')
      ) {
        event.preventDefault();
        document.getElementById('q').focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const run = (at) => {
    const item = items[at];
    setOn(false);
    if (item) setTimeout(() => item.run(), 30);
  };
  return (
    <div
      id="pal"
      className={on ? 'on' : ''}
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && setOn(false)}
    >
      <div className="box">
        <input
          id="palIn"
          ref={input}
          value={text}
          placeholder="Type a store name or an action…"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setText(event.target.value);
            setIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setIndex(Math.min(items.length - 1, index + 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setIndex(Math.max(0, index - 1));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              run(index);
            }
          }}
        />
        <div className="list" id="palList" ref={list}>
          {items.length ? (
            items.map((item, at) => {
              const customer = item.store
                ? appState.customers.find((one) => one.name === item.store)
                : null;
              return (
                <div
                  key={`${item.store || ''}${item.label}`}
                  className={`it${at === index ? ' on' : ''}`}
                  role="presentation"
                  onMouseEnter={() => setIndex(at)}
                  onClick={() => run(at)}
                >
                  {item.store ? (
                    <Moon status={customer ? statusOf(customer.slug) : null} size={18} />
                  ) : null}
                  <span className="g">
                    {item.label}
                    {item.store ? <small>{`  ${item.store}`}</small> : null}
                  </span>
                </div>
              );
            })
          ) : (
            <div className="none">
              Nothing matches. Try a store name or an action like &quot;renew&quot;.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
export const kbdHint = isMac ? '⌘ K' : 'Ctrl K';
