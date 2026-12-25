import React, { useState } from 'react';
import { act } from '../../lib/act.js';
import { api } from '../../lib/api.js';
import { doJob } from '../../lib/jobs.js';
import { loadCustomers, meta, refresh } from '../../state/store.js';
import Field, { IconWrap } from '../../ui/Field.jsx';
import { confirmBox, failBox } from '../../ui/dialogs.jsx';
import { toast } from '../../ui/ui.js';
import OwnDomainCard from './OwnDomainCard.jsx';

// The store's own address under your domain (with Turnstile), the photo address, the customer's own domain and the web address.
export default function AddressTab({ customer }) {
  const st = meta.settings;
  const ready = !!(st.domain && st.cfTokenSet);
  const [sub, setSub] = useState(customer.domain ? customer.domain.split('.')[0] : customer.slug);
  const [addr, setAddr] = useState(customer.url || '');
  const full = `${(sub || customer.slug).toLowerCase().replace(/[^a-z0-9-]/g, '')}.${st.domain || 'yourdomain.com'}`;
  const reload = async () => {
    await loadCustomers();
    refresh();
  };
  const run = async () => {
    if (
      !(await confirmBox(
        `Use ${full}?`,
        `The shop gets this address (Cloudflare adds the DNS record and certificate), a Turnstile human-verification widget is created for it, its keys are saved on this store, and the shop is published again. The old address keeps working.`,
        'Set it up',
      ))
    )
      return;
    try {
      const job = await doJob('POST', `/api/customers/${customer.slug}/address-setup`, { sub });
      toast(`Live at ${job?.url || full}`);
    } catch (error) {
      await failBox(error);
    }
    await reload();
  };
  const photos = async (off) => {
    const host = `${customer.slug}-img.${st.domain}`;
    if (
      !(await confirmBox(
        off ? 'Send photos through the shop again?' : `Load photos from ${host}?`,
        off
          ? 'Photos go back to loading through the shop. This is slower and counts as shop traffic, but nothing else changes.'
          : 'The photo storage gets its own address, so Cloudflare serves photos from its cache and the shop is not run for each one. This cuts the shop traffic a lot. The shop is published again. Prescriptions and receipts stay private.',
        off ? 'Turn off' : 'Turn on',
      ))
    )
      return;
    try {
      await doJob('POST', `/api/customers/${customer.slug}/images-setup`, { off });
      toast(off ? 'Photos go through the shop again' : `Photos load from ${host}`);
    } catch (error) {
      await failBox(error);
    }
    await reload();
  };
  let own;
  if (!customer.live)
    own = (
      <div className="card">
        <h2>Own address and human verification</h2>
        <p className="muted">Available once the store is live. Make it live first.</p>
      </div>
    );
  else if (!ready)
    own = (
      <div className="card">
        <h2>Own address and human verification</h2>
        <p className="muted">
          Give each store its own address like shop.yourdomain.com, with Turnstile bot protection
          switched on, in one step. First save the domain you own and a Cloudflare access token in
          Setup.
        </p>
        <a className="btn p" href="#/setup">
          Open Setup
        </a>
      </div>
    );
  else
    own = (
      <div className="card">
        <h2>Own address and human verification</h2>
        <p className="muted" style={{ marginTop: -4 }}>
          {customer.domain
            ? `This store is at ${customer.domain}. Run it again to change the address name or repair it.`
            : 'Gives this store its own address under your domain and turns on Turnstile (free human verification) for it, in one step.'}
        </p>
        <div className="row">
          <div style={{ flex: 1, minWidth: 200 }}>
            <Field label="Address name">
              <input
                value={sub}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setSub(event.target.value)}
              />
            </Field>
          </div>
          <div style={{ alignSelf: 'end', paddingBottom: 10 }}>
            <b>{full}</b>
          </div>
          <button type="button" className="btn p" style={{ alignSelf: 'end' }} onClick={run}>
            {customer.domain ? 'Set it up again' : 'Set it up'}
          </button>
        </div>
        {customer.turnstile ? (
          <div className="notice ok" style={{ marginTop: 10 }}>
            Human verification (Turnstile) is on for this store.
          </div>
        ) : null}
      </div>
    );
  return (
    <>
      {own}
      {customer.live && ready ? <OwnDomainCard customer={customer} /> : null}
      {customer.live && ready ? (
        <div className="card">
          <h2>Photo address</h2>
          <p className="muted" style={{ marginTop: -4 }}>
            {customer.imageHost
              ? `Photos load from ${customer.imageHost}, straight from Cloudflare's cache.`
              : 'Photos currently load through the shop, which counts every photo as shop traffic. Give the photo storage its own address to stop that.'}
          </p>
          <div className="row">
            <button type="button" className="btn p" onClick={() => photos(false)}>
              {customer.imageHost ? 'Set it up again' : 'Turn on'}
            </button>
            {customer.imageHost ? (
              <button type="button" className="btn" onClick={() => photos(true)}>
                Turn off
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="card">
        <h2>Web address</h2>
        <p className="muted" style={{ marginTop: -4 }}>
          Used by the Shop, Admin and Side by side buttons. It is filled in when the store is
          published. Change it here only if you set the domain up outside the Console.
        </p>
        <div className="row">
          <div style={{ flex: 1, minWidth: 240 }}>
            <IconWrap name="link">
              <input
                value={addr}
                placeholder="https://shop.acme.pk"
                onChange={(event) => setAddr(event.target.value)}
              />
            </IconWrap>
          </div>
          <button
            type="button"
            className="btn p"
            onClick={() =>
              act(
                () => api('PUT', `/api/customers/${customer.slug}/address`, { url: addr }),
                'Address saved',
              )
            }
          >
            Save address
          </button>
        </div>
      </div>
    </>
  );
}
