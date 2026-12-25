import { useEffect, useState } from 'react';
import { getSettings } from '../shared/lib/siteStore.js';

// What shoppers see while the store is switched off. It must read like a short, temporary hiccup
// and never say why (the real reason is only for the store's admin).
export default function MaintenancePage() {
  const settings = getSettings();
  const { brand } = settings.site;
  const [checking, setChecking] = useState(false);

  const check = async (manual) => {
    if (manual) setChecking(true);
    try {
      const response = await fetch('/api/settings', { cache: 'no-store' });
      const data = await response.json();
      if (!data.maintenance) {
        window.location.reload();
        return;
      }
    } catch {
      /* still offline: keep waiting */
    }
    if (manual) setTimeout(() => setChecking(false), 900);
  };

  useEffect(() => {
    // look again every minute, so shoppers are let back in without doing anything
    const currentSetInterval = setInterval(() => check(false), 60000);
    return () => clearInterval(currentSetInterval);
  }, []);
  useEffect(() => {
    document.title = `${brand.name} · Back soon`;
  }, [brand.name]);

  const wa = (settings.whatsapp || '').replace(/\D/g, '');
  return (
    <main className="maint" role="main">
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
        <h1>We&rsquo;ll be right back</h1>
        <p className="maint-text">
          We&rsquo;re doing a quick bit of maintenance to keep things running smoothly. It&rsquo;s
          only a short pause, and the store will be back very soon.
        </p>
        <p className="maint-text">
          Thank you for your patience. Please check again in a little while.
        </p>
        <div className="maint-actions">
          <button type="button" className="btn" onClick={() => check(true)} disabled={checking}>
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
