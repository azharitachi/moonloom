import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { barNow, watchBar } from '../lib/api.js';
import { subscribeTray, trayClose, trayMin, trayNow, trayToggle } from '../lib/jobs.js';
import { closeMenu, snapshot, subscribe } from './ui.js';

const SIDE_W = 'moonloom_console_side_w';

// The thin bar across the top of the page while requests are in flight.
export function TopBar() {
  const bar = useSyncExternalStoreFor(watchBar, barNow);
  return (
    <div id="topbar" data-testid="top-progress" className={bar.visible ? 'on' : ''}>
      <div style={{ width: `${bar.width}%` }} />
    </div>
  );
}
// watchBar hands out a fresh object each time, so keep the last one for React
function useSyncExternalStoreFor(watch, read) {
  const last = useRef(read());
  return useSyncExternalStore(
    (notify) =>
      watch((value) => {
        last.current = value;
        notify();
      }),
    () => last.current,
  );
}

// The side panel can be dragged wider or narrower by its left edge (or with the arrow keys on the grip); the width is remembered.
function SideGrip({ target }) {
  const from = useRef(null);
  const limit = () => Math.min(window.innerWidth - 60, 1200);
  const set = (value, keep) => {
    const round = Math.round(Math.max(360, Math.min(value, limit())));
    target.current.style.width = `${round}px`;
    if (keep) {
      try {
        localStorage.setItem(SIDE_W, String(round));
      } catch {
        /* not remembered in private mode */
      }
    }
    return round;
  };
  useEffect(() => {
    let saved = 0;
    try {
      saved = Number(localStorage.getItem(SIDE_W));
    } catch {
      /* ignore */
    }
    if (saved) set(saved, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const end = () => {
    if (!from.current) return;
    from.current = null;
    document.documentElement.classList.remove('resizing');
    set(target.current.getBoundingClientRect().width, true);
  };
  return (
    <div
      className="grip"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the panel. Drag, or use the left and right arrow keys. Double-click to reset."
      tabIndex={0}
      data-testid="side-grip"
      onPointerDown={(event) => {
        event.preventDefault();
        from.current = { x: event.clientX, w: target.current.getBoundingClientRect().width };
        event.currentTarget.setPointerCapture(event.pointerId);
        document.documentElement.classList.add('resizing');
      }}
      onPointerMove={(event) =>
        from.current && set(from.current.w - (event.clientX - from.current.x), false)
      }
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const step = event.shiftKey ? 80 : 20;
        set(
          target.current.getBoundingClientRect().width + (event.key === 'ArrowLeft' ? step : -step),
          true,
        );
      }}
      onDoubleClick={() => {
        target.current.style.width = '';
        try {
          localStorage.removeItem(SIDE_W);
        } catch {
          /* ignore */
        }
      }}
    />
  );
}

// A native <dialog> that is open exactly while it has something to show.
function Box({ item, id, bodyId, side }) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    if (item && !node.open) node.showModal();
    if (!item && node.open) node.close();
  }, [item]);
  return (
    <dialog
      id={id}
      ref={ref}
      className={side ? `side${item?.wide ? ' wide' : ''}` : undefined}
      onClose={() => item?.close(undefined)}
    >
      {side ? <SideGrip target={ref} /> : null}
      <div className="in" id={bodyId}>
        {item ? <Slot key={item.id} item={item} /> : null}
      </div>
    </dialog>
  );
}
const Slot = ({ item }) => item.render(item.close);

function Tray() {
  const tray = useSyncExternalStore(subscribeTray, trayNow);
  const log = useRef(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [tray.log]);
  return (
    <div
      id="tray"
      className={tray.min ? 'min' : ''}
      style={{ display: tray.open ? 'block' : 'none' }}
    >
      <div className="hd" id="trayHd" role="presentation" onClick={trayToggle} onKeyDown={() => {}}>
        <span className="spin" id="traySpin" style={{ display: tray.running ? 'block' : 'none' }} />
        <span id="trayTitle">{tray.title}</span>
        <span className="sp" />
        <button
          type="button"
          id="trayMin"
          title="Collapse"
          onClick={(event) => {
            event.stopPropagation();
            trayMin(!tray.min);
          }}
        >
          –
        </button>
        <button
          type="button"
          id="trayClose"
          title="Hide"
          onClick={(event) => {
            event.stopPropagation();
            trayClose();
          }}
        >
          ✕
        </button>
      </div>
      <pre id="trayLog" ref={log}>
        {tray.log}
      </pre>
    </div>
  );
}

export default function Host({ withTray = true }) {
  const ui = useSyncExternalStore(subscribe, snapshot);
  useEffect(() => {
    const onKey = (event) => event.key === 'Escape' && closeMenu();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <div id="toasts">
        {ui.toasts.map((item) => (
          <div key={item.id} className={`toast ${item.kind}`}>
            {item.message}
          </div>
        ))}
      </div>
      {withTray ? <Tray /> : null}
      <Box item={ui.dlg} id="dlg" bodyId="dlgBody" />
      <Box item={ui.side} id="sidePanel" bodyId="sideBody" side />
      {ui.menu ? (
        <div className="menu" style={{ top: ui.menu.top, left: ui.menu.left }}>
          {ui.menu.items.map((item, index) =>
            item === '-' ? (
              // eslint-disable-next-line react/no-array-index-key
              <hr key={`rule${index}`} />
            ) : (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  closeMenu();
                  item.run();
                }}
              >
                {item.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </>
  );
}
