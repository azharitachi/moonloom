import React, { useEffect, useState } from 'react';
import { forgetKey } from '../lib/api.js';
import { meta } from '../state/store.js';

// Signed out after 30 minutes without activity. Moving the mouse, pressing a key, scrolling or touching the screen counts.
// The page checking for news in the background does not. Online, the sign-in cookie also ends 30 minutes after the last
// request, so closing the tab is covered too.
const IDLE_MS = 30 * 60 * 1000;

export function useIdle(cloud) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    if (cloud === null) return undefined; // not signed in yet
    let last = Date.now();
    const touch = () => {
      last = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart', 'mousemove'];
    for (const item of events)
      window.addEventListener(item, touch, { passive: true, capture: true });
    let timer = 0;
    const check = async () => {
      if (Date.now() - last < IDLE_MS) return;
      clearInterval(timer);
      if (cloud) await fetch('/_auth/logout', { method: 'POST' }).catch(() => {});
      forgetKey(); // locally, the key is forgotten: the link from the terminal is needed again
      document.body.className = '';
      setOut(true);
    };
    timer = setInterval(check, meta.polling?.sessionCheck || 15000);
    const onVisible = () => document.hidden || check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      for (const item of events) window.removeEventListener(item, touch, { capture: true });
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [cloud]);
  return out;
}

export function SignedOut({ cloud }) {
  return (
    <div
      role="alert"
      data-testid="idle-signed-out"
      style={{
        maxWidth: 420,
        margin: '18vh auto',
        padding: '0 20px',
        textAlign: 'center',
        fontFamily: 'system-ui,sans-serif',
        lineHeight: 1.5,
      }}
    >
      <h1 style={{ fontSize: 22, margin: '0 0 10px' }}>You were signed out</h1>
      <p style={{ margin: '0 0 18px', color: '#555' }}>
        Nothing was touched for 30 minutes, so the Console signed you out to keep your stores safe.
      </p>
      {cloud ? (
        <a className="btn p" href="/">
          Sign in again
        </a>
      ) : (
        <p style={{ color: '#555' }}>
          Open the Console again from the link printed in the terminal.
        </p>
      )}
    </div>
  );
}
