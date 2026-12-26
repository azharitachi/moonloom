import React, { useRef, useState } from 'react';
import Field from '../ui/Field.jsx';
import { SideHead } from '../ui/dialogs.jsx';
import { panel, toast } from '../ui/ui.js';

// Change your own password (online Console, admins and sales partners). The owner's password is set with
// `node scripts/cloud-console-sync.mjs`. Everyone else can change theirs here, and must do it the first time they sign in and after a
// reset (the sign-in page asks for it before anything else opens).
function PasswordPanel({ close }) {
  const [current, setCurrent] = useState('');
  const [first, setFirst] = useState('');
  const [again, setAgain] = useState('');
  const [bad, setBad] = useState('');
  const start = useRef(null);
  const save = async () => {
    setBad('');
    if (first !== again) {
      setBad('The two new passwords are not the same.');
      return;
    }
    try {
      const response = await fetch('/_auth/change-password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ current, next: first }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Something went wrong.');
      close();
      toast('Password changed. Other devices are signed out.');
    } catch (error) {
      setBad(error.message);
    }
  };
  return (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>Change your password</h2>
      </SideHead>
      <div className="notice">
        Use at least 12 characters. You will stay signed in here; anywhere else you are signed in
        will be signed out.
      </div>
      <Field label="Current password">
        <input
          ref={start}
          type="password"
          autoComplete="current-password"
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
        />
      </Field>
      <Field label="New password">
        <input
          type="password"
          autoComplete="new-password"
          value={first}
          onChange={(event) => setFirst(event.target.value)}
        />
      </Field>
      <Field label="New password again">
        <input
          type="password"
          autoComplete="new-password"
          value={again}
          onChange={(event) => setAgain(event.target.value)}
        />
      </Field>
      {bad ? <div className="notice bad">{bad}</div> : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close()}>
          Cancel
        </button>
        <button type="button" className="btn p" onClick={save}>
          Save password
        </button>
      </div>
    </>
  );
}
export const changePasswordPanel = () => panel((close) => <PasswordPanel close={close} />);
