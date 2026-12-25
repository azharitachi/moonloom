import React, { useState } from 'react';
import { api } from '../lib/api.js';
import { pending, usePage } from '../lib/usePage.jsx';
import { meta } from '../state/store.js';

// every try to make a free account, so bots can be told from people (owners and admins)
const VERDICTS = {
  joined: ['Account made', 'ok'],
  code_sent: ['Code emailed, not yet entered', ''],
  bot: ['Blocked as a bot', 'bad'],
  busy: ['Too many from one network', 'bad'],
  exists: ['Email already has an account', ''],
  mail_failed: ['Email could not be sent', 'bad'],
};
let savedFilter = 'all';

function List() {
  const state = usePage(() => api('POST', '/_auth/signups', {}));
  const [filter, setFilter] = useState(savedFilter);
  const wait = pending(state);
  if (wait) return wait;
  const { data } = state;
  const rows = data.attempts.filter((item) => filter === 'all' || item.verdict === filter);
  const count = (verdict) => data.attempts.filter((item) => item.verdict === verdict).length;
  return (
    <>
      <h1>Sign-ups</h1>
      <p className="muted">
        Every try to make a free account in the last few weeks (newest 300). A try is blocked as a
        bot when the bot check fails, a hidden field is filled in, or the form is sent in under a
        second and a half. Look for the same network or the same provider again and again.
      </p>
      {data.on ? null : (
        <div className="notice warn">
          Sign-up is switched off: the bot check keys are not set on the sign-in Worker
          (TURNSTILE_SITE_KEY and TURNSTILE_SECRET), or SELF_SIGNUP is off.
        </div>
      )}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
        {[['all', 'All'], ...Object.entries(VERDICTS).map(([key, [text]]) => [key, text])].map(
          ([key, text]) => (
            <button
              type="button"
              key={key}
              className={filter === key ? 'btn p' : 'btn'}
              onClick={() => {
                savedFilter = key;
                setFilter(key);
              }}
            >
              {`${text} (${key === 'all' ? data.attempts.length : count(key)})`}
            </button>
          ),
        )}
      </div>
      {rows.length ? (
        <div className="card" style={{ overflow: 'auto' }}>
          <table data-testid="signups">
            <tbody>
              <tr>
                {['When', 'Result', 'Email', 'Network address', 'Country', 'Provider', 'Why'].map(
                  (head) => (
                    <th key={head}>{head}</th>
                  ),
                )}
              </tr>
              {rows.map((item) => {
                const [text, tone] = VERDICTS[item.verdict] || [item.verdict, ''];
                return (
                  <tr key={`${item.at}-${item.email}-${item.ip}`}>
                    <td>{new Date(item.at).toLocaleString()}</td>
                    <td>
                      <span className={`chip ${tone}`}>{text}</span>
                    </td>
                    <td>{item.email}</td>
                    <td>{item.ip}</td>
                    <td>{item.country}</td>
                    <td>{item.network}</td>
                    <td className="small muted" title={item.agent}>
                      {item.detail}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">Nothing here yet.</p>
      )}
    </>
  );
}

export default function Signups() {
  if (!meta.cloud)
    return (
      <>
        <h1>Sign-ups</h1>
        <div className="notice">Free accounts are made on the online Console only.</div>
      </>
    );
  return <List />;
}
