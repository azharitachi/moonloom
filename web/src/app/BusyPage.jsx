import { useEffect, useState } from 'react';
import { getSettings } from '../shared/lib/siteStore.js';

// What shoppers see once the store has served all the visits it may serve today (the daily limit set from the Console).
// It says the shop is busy and when to come back, and never mentions plans, limits or who to ask (that is for the store's owner).
export default function BusyPage({ retryAfter = 0 }) {
  const settings = getSettings();
  const { brand } = settings.site;
  const [checking, setChecking] = useState(false);
  const [still, setStill] = useState(false);

  const check = async () => {
    setChecking(true);
    setStill(false);
    try {
      const response = await fetch('/api/products?limit=1', { cache: 'no-store' });
      if (response.ok) {
        window.location.reload();
        return;
      }
    } catch {
      /* offline: say it is still closed */
    }
    setTimeout(() => {
      setChecking(false);
      setStill(true);
    }, 700);
  };

  useEffect(() => {
    document.title = `${brand.name} · Please come back tomorrow`;
  }, [brand.name]);
  useEffect(() => {
    // let people back in on their own when the new day starts (no polling before that, so a waiting tab costs nothing)
    if (!retryAfter) return undefined;
    const currentSetTimeout = setTimeout(
      () => window.location.reload(),
      Math.min(retryAfter, 86400) * 1000 + 2000,
    );
    return () => clearTimeout(currentSetTimeout);
  }, [retryAfter]);

  const wa = (settings.whatsapp || '').replace(/\D/g, '');
  return (
    <main className="maint" role="main" data-testid="busy-page">
      <div className="maint-card">
        {brand.logo_url ? (
          <img className="maint-logo" src={brand.logo_url} alt={brand.name} />
        ) : (
          <span className="maint-mark" aria-hidden="true">
            {brand.mark}
          </span>
        )}
        <p className="maint-brand">{brand.name}</p>
        <div className="maint-art" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <h1>We&rsquo;re very busy today</h1>
        <p className="maint-text">
          So many people have visited today that we can&rsquo;t take any more right now. Please come
          back tomorrow and we&rsquo;ll be happy to see you.
        </p>
        <p className="maint-text">Thank you for your patience.</p>
        {still && (
          <p className="maint-text" role="status">
            Still closed for today. Please try again tomorrow.
          </p>
        )}
        <div className="maint-actions">
          <button type="button" className="btn" onClick={check} disabled={checking}>
            {checking ? 'Checking…' : 'Check again'}
          </button>
          {wa && (
            <a
              className="btn btn-ghost"
              href={`https://wa.me/${wa}`}
              target="_blank"
              rel="noreferrer"
            >
              Message us on WhatsApp
            </a>
          )}
        </div>
      </div>
    </main>
  );
}
