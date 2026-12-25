import React, { useState } from 'react';
import { act } from '../../lib/act.js';
import { doJob } from '../../lib/jobs.js';
import { resetFlow } from '../../flows/lifecycle.jsx';
import Field from '../../ui/Field.jsx';

const PLACEHOLDER = {
  name: 'e.g. eStore Operations Support',
  email: 'help@yourcompany.com',
  phone: '+92 300 0000000',
  whatsapp: '+92 300 0000000',
  hours: 'Mon–Sat, 10am–7pm',
};

// Access and support: the admin's sign-in and the contact shown when a subscription ends.
export default function AccessTab({ customer, data }) {
  const sup = data.support || {};
  const [value, setValue] = useState(
    Object.fromEntries(Object.keys(PLACEHOLDER).map((key) => [key, sup[key] || ''])),
  );
  const input = (key) => (
    <input
      value={value[key]}
      placeholder={PLACEHOLDER[key]}
      onChange={(event) => setValue({ ...value, [key]: event.target.value })}
    />
  );
  return (
    <>
      <div className="card">
        <h2>Admin sign-in</h2>
        <p className="muted" style={{ marginTop: -4 }}>
          The store&apos;s admin signs in with {customer.adminEmail}. Passwords are never stored, so
          if they forget it you make a new one.
        </p>
        <button type="button" className="btn" onClick={() => resetFlow(customer)}>
          Make a new admin password…
        </button>
      </div>
      <div className="card">
        <h2>Support contact</h2>
        <p className="muted small" style={{ marginTop: -4 }}>
          Shown to this customer&apos;s admin when their subscription ends, so they know how to
          reach you.
        </p>
        <div className="form">
          <div className="two">
            <Field label="Name">{input('name')}</Field>
            <Field label="Email">{input('email')}</Field>
          </div>
          <div className="two">
            <Field label="Phone">{input('phone')}</Field>
            <Field label="WhatsApp">{input('whatsapp')}</Field>
          </div>
          <Field label="Hours">{input('hours')}</Field>
          <div>
            <button
              type="button"
              className="btn p"
              onClick={() =>
                act(
                  () =>
                    doJob(
                      'POST',
                      `/api/customers/${customer.slug}/support`,
                      Object.fromEntries(
                        Object.entries(value).map(([key, text]) => [`support_${key}`, text]),
                      ),
                    ),
                  'Support contact saved',
                  customer.slug,
                )
              }
            >
              Save support contact
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
