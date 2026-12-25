import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { forgetKey } from '../lib/api.js';
import { ROLE_NAME, isApprover, meta, useStore } from '../state/store.js';
import { changePasswordPanel } from '../pages/Password.jsx';
import Host, { TopBar } from './Host.jsx';
import Icon from './Icon.jsx';
import Palette, { kbdHint, openPalette } from './Palette.jsx';

const MOON_PATH = 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z';
const SUN_PATH =
  'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4';
function LOGO(size) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="11.5" fill="#20244A" />
      <path d="M15 4.2a8 8 0 1 0 4.8 12.4A6.6 6.6 0 0 1 15 4.2z" fill="#F4D58D" />
    </svg>
  );
}

// Light or dark Console (remembered in this browser; with no choice the device decides).
export function ModeButton() {
  const root = document.documentElement;
  const [dark, setDark] = useState(root.dataset.mode === 'dark');
  useEffect(() => {
    root.style.colorScheme = dark ? 'dark' : 'light';
  }, [dark, root]);
  return (
    <button
      type="button"
      className="pal-btn"
      id="modeBtn"
      data-testid="mode-toggle"
      onClick={() => {
        const next = !dark;
        root.dataset.mode = next ? 'dark' : 'light';
        try {
          localStorage.setItem('ml_mode', root.dataset.mode);
        } catch {
          /* not remembered in private mode */
        }
        setDark(next);
      }}
    >
      <svg
        className="ico"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path id="modeIcon" d={dark ? SUN_PATH : MOON_PATH} />
      </svg>
      <span id="modeText">{dark ? 'Light mode' : 'Dark mode'}</span>
    </button>
  );
}

function groupsFor() {
  const mgr = !isApprover();
  const can = meta.me?.can || {};
  return [
    [
      '',
      [
        ['', 'Overview', 'home'],
        ['view', 'Side by side', 'cols'],
      ],
    ],
    [
      'Stores',
      [
        ...(can.onboard === false ? [] : [['add', 'Add a store', 'plus']]),
        ...(mgr ? [] : [['setup', 'Setup', 'gear']]),
        ...(mgr ? [] : [['caches', 'Caches', 'cols']]),
      ],
    ],
    [
      'Money and contracts',
      [
        ...(can.billing === false
          ? []
          : [
              ['billing', 'Billing', 'card'],
              ['commissions', mgr ? 'My commission' : 'Commissions', 'cols'],
            ]),
        ['contracts', 'Contracts', 'text'],
      ],
    ],
    [
      'Work',
      [
        ['activity', mgr ? 'My activity' : 'Activity', 'text'],
        ['approvals', mgr ? 'My requests' : 'Approvals', 'check'],
      ],
    ],
    [
      'People',
      mgr
        ? []
        : [
            ['partners', 'People', 'user'],
            ['access', 'Access', 'gear'],
            ['agreements', 'Agreements', 'text'],
            ['signups', 'Sign-ups', 'user'],
          ],
    ],
  ];
}

function Nav() {
  useStore();
  const route = useLocation().pathname.replace(/^\//, '').split('/');
  return (
    <nav className="nav" id="nav">
      {groupsFor()
        .filter(([, items]) => items.length)
        .flatMap(([name, items]) => [
          name ? (
            <div className="nav-h" key={`h-${name}`}>
              {name}
            </div>
          ) : null,
          ...items.map(([key, text, symbol]) => (
            <a
              key={key || 'overview'}
              className={
                (route[0] || '') === key || (key === '' && route[0] === 'store') ? 'on' : ''
              }
              href={`#/${key}`}
              aria-current={key === '' ? 'page' : undefined}
            >
              <Icon name={symbol} />
              {text}
              {key === 'approvals' ? (
                <span
                  className="badge"
                  id="waitBadge"
                  style={{ display: meta.me?.waiting ? '' : 'none' }}
                >
                  {meta.me?.waiting || ''}
                </span>
              ) : null}
            </a>
          )),
        ])}
    </nav>
  );
}

// On a phone a table becomes a stack of cards: each cell carries the name of its column, so nothing is hidden off to the side.
// (Tables inside formatted documents, such as a contract, keep their shape.)
function useStackedTables() {
  useEffect(() => {
    const label = (table) => {
      if (table.dataset.stack || table.closest('.rich, .rich-page, .agreement-text')) return;
      const head = [...table.rows].find((row) => row.querySelector('th'));
      if (!head) return;
      const names = [...head.cells].map((cell) => cell.textContent.trim());
      for (const row of table.rows) {
        if (row !== head)
          [...row.cells].forEach((cell, index) =>
            cell.setAttribute('data-label', names[index] || ''),
          );
      }
      table.dataset.stack = '1';
      table.classList.add('stack');
    };
    let queued = false;
    const scan = () => {
      queued = false;
      document.querySelectorAll('table:not([data-stack])').forEach(label);
    };
    const watcher = new MutationObserver(() => {
      if (!queued) {
        queued = true;
        requestAnimationFrame(scan);
      }
    });
    watcher.observe(document.body, { childList: true, subtree: true });
    scan();
    return () => watcher.disconnect();
  }, []);
}

// On a narrow screen the sidebar is a drawer: the menu button in the top bar opens it; a tap on a link, on the dark area, or Esc closes it.
function useDrawer() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => {
    document.body.classList.toggle('nav-open', open);
    document.getElementById('menuBtn')?.setAttribute('aria-expanded', String(open));
    if (open) document.getElementById('aside')?.querySelector('a, button')?.focus();
    return () => document.body.classList.remove('nav-open');
  }, [open]);
  useEffect(() => {
    setOpen(false);
  }, [location]);
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setOpen((was) => {
          if (was) document.getElementById('menuBtn')?.focus();
          return false;
        });
      }
    };
    document.addEventListener('keydown', onKey);
    // back to a wide window: the drawer state must not stay behind
    const wide = window.matchMedia('(min-width: 861px)');
    const onWide = () => setOpen(false);
    wide.addEventListener('change', onWide);
    return () => {
      document.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
    };
  }, []);
  return [open, setOpen];
}

export default function Shell({ children, wide }) {
  const { meta: info } = useStore();
  const [open, setOpen] = useDrawer();
  useStackedTables();
  const me = info.me || {};
  return (
    <>
      <TopBar />
      <header className="mbar" id="mbar">
        <button
          id="menuBtn"
          type="button"
          className="mbtn"
          aria-label="Open the menu"
          aria-expanded={open}
          aria-controls="aside"
          data-testid="menu-button"
          onClick={() => setOpen(!open)}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            width="22"
            height="22"
          >
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <span className="mtitle">{LOGO(24)} eStore Operations</span>
        <button
          id="menuSearch"
          type="button"
          className="mbtn"
          aria-label="Do anything: search stores and actions"
          onClick={openPalette}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            width="22"
            height="22"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
        </button>
      </header>
      <div id="scrim" role="presentation" onClick={() => setOpen(false)} />
      <div className="app">
        <aside
          id="aside"
          onClick={(event) => event.target.closest('a, .pal-btn') && setOpen(false)}
          role="presentation"
        >
          <div className="brand">
            {LOGO(30)} eStore Operations
            <button
              type="button"
              className="mclose"
              id="menuClose"
              aria-label="Close the menu"
              onClick={() => {
                setOpen(false);
                document.getElementById('menuBtn')?.focus();
              }}
            >
              ✕
            </button>
          </div>
          <Nav />
          <button type="button" className="pal-btn" id="palBtn" onClick={openPalette}>
            <Icon name="search" />
            <span>Do anything</span>
            <span className="kbd" id="kbdHint">
              {kbdHint}
            </span>
          </button>
          <ModeButton />
          <div className="ver" id="ver">
            {me.email ? `${me.email} (${ROLE_NAME[me.role]}) · ` : ''}
            {`Version ${info.version}`}
            {info.cloud ? (
              <>
                {' · '}
                {me.role === 'owner' ? null : (
                  <>
                    <a
                      href="#top"
                      onClick={(event) => {
                        event.preventDefault();
                        changePasswordPanel();
                      }}
                    >
                      Change password
                    </a>
                    {' · '}
                  </>
                )}
                <a
                  href="/"
                  onClick={async (event) => {
                    event.preventDefault();
                    await fetch('/_auth/logout', { method: 'POST' });
                    forgetKey();
                    window.location.href = '/';
                  }}
                >
                  Sign out
                </a>
              </>
            ) : null}
          </div>
        </aside>
        <main id="main" className={wide ? 'wide' : undefined}>
          {children}
        </main>
      </div>
      <Host />
      <Palette />
    </>
  );
}
