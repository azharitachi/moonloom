import { useEffect, useRef } from 'react';
import { useSettings } from '../../../shared/hooks/useSettings.js';

const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading;
const loadScript = () =>
  (loading ||= new Promise((resolve) => {
    if (window.turnstile) return resolve();
    const element = document.createElement('script');
    element.src = SRC;
    element.async = true;
    element.onload = resolve;
    document.head.appendChild(element);
  }));

// Cloudflare's "I am human" check. Renders only when TURNSTILE_SITE_KEY is set on the server.
// resetKey: change it to get a fresh check (a token can be used once).
export default function Turnstile({ onToken, resetKey }) {
  const { turnstileSiteKey } = useSettings();
  const box = useRef(null);

  useEffect(() => {
    if (!turnstileSiteKey) return undefined;
    let id;
    onToken('');
    loadScript().then(() => {
      if (!box.current || !window.turnstile) return;
      id = window.turnstile.render(box.current, {
        sitekey: turnstileSiteKey,
        callback: onToken,
        'expired-callback': () => onToken(''),
        'error-callback': () => onToken(''),
      });
    });
    return () => {
      if (id != null && window.turnstile) window.turnstile.remove(id);
    };
  }, [turnstileSiteKey, resetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return turnstileSiteKey ? <div ref={box} className="turnstile" /> : null;
}
