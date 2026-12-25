import React, { useEffect, useState } from 'react';
import { api, forgetKey } from '../lib/api.js';
import { fmt } from '../lib/format.js';
import { usePage, pending } from '../lib/usePage.jsx';
import { confirmBox } from '../ui/dialogs.jsx';
import { RichView } from '../ui/Rich.jsx';
import Host from '../ui/Host.jsx';

// The agreement a sales partner signs before first use. Shown instead of the Console. There is no way around it: the server
// refuses everything else until it is accepted.
function Declined() {
  return (
    <div className="consent-wrap">
      <div className="consent">
        <h1>You declined the agreement</h1>
        <p className="muted">
          You have been signed out. You cannot use the eStore Operations Console unless you accept
          it. Close this page, or sign in again when you are ready to read and accept it.
        </p>
        <a className="btn p" href="/">
          Sign in again
        </a>
      </div>
    </div>
  );
}

export default function Consent({ me }) {
  useEffect(() => {
    document.body.classList.add('consenting');
  }, []);
  const state = usePage(() => api('GET', '/api/consent'));
  const [said, setSaid] = useState('');
  const [bad, setBad] = useState('');
  const [declined, setDeclined] = useState(false);
  const wait = pending(state);
  if (declined) return <Declined />;
  if (wait) return wait;
  const { agreement: ag, emailedAt, emailReady } = state.data;
  const good =
    said ||
    (emailedAt
      ? `We emailed the agreement to ${me?.email} on ${fmt(emailedAt)}. Open that email, read it and sign with the link inside.`
      : '');
  return (
    <>
      <div className="consent-wrap">
        <div className="consent">
          <h1>{ag.title}</h1>
          <p className="muted">
            Welcome{me?.email ? `, ${me.email}` : ''}. You must sign this agreement before you can
            use the eStore Operations Console. It is signed from your email, not here.
          </p>
          <RichView text={ag.text} tabIndex={0} />
          {good ? <div className="notice">{good}</div> : null}
          {bad ? <div className="notice bad">{bad}</div> : null}
          {emailReady ? null : (
            <div className="notice bad">
              Email is not set up on this Console yet, so the agreement cannot be sent. Ask an admin
              to add the business details and Resend key under Setup → Billing and emails.
            </div>
          )}
          <div className="row" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn"
              data-testid="consent-reject"
              onClick={async () => {
                if (
                  await confirmBox(
                    'Decline the agreement?',
                    'You will be signed out and cannot use the Console until you sign it.',
                    'Decline and sign out',
                    true,
                  )
                ) {
                  try {
                    await api('POST', '/api/consent', { accept: false });
                  } catch (error) {
                    setBad(error.message);
                    return;
                  }
                  await fetch('/_auth/logout', { method: 'POST' }).catch(() => {});
                  forgetKey();
                  setDeclined(true);
                }
              }}
            >
              I do not accept
            </button>
            <button
              type="button"
              className="btn"
              data-testid="consent-check"
              onClick={() => window.location.reload()}
            >
              I have signed: continue
            </button>
            <button
              type="button"
              className="btn p"
              disabled={!emailReady}
              data-testid="consent-email"
              onClick={async () => {
                setBad('');
                try {
                  await api('POST', '/api/consent/send', {});
                  setSaid(
                    `Sent to ${me?.email}. Open that email and sign with the link inside. It can take a minute to arrive.`,
                  );
                } catch (error) {
                  setBad(error.message);
                }
              }}
            >
              {emailedAt ? 'Email it to me again' : 'Email me the agreement'}
            </button>
          </div>
          <p className="small muted">
            How it works: we email you this agreement and a link. You open the link, type your full
            name and press “I agree and sign”. Your signature is tied to this email address. We keep
            this text, your name, the time and your browser details, and we email you the signed
            copy.
          </p>
        </div>
      </div>
      <Host withTray={false} />
    </>
  );
}
