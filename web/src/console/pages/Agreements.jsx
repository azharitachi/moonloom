import React, { useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { fmt, plural } from '../lib/format.js';
import { pending, usePage } from '../lib/usePage.jsx';
import { refresh } from '../state/store.js';
import Field from '../ui/Field.jsx';
import { RichEditor, RichView } from '../ui/Rich.jsx';
import { SideHead, copyText, failBox } from '../ui/dialogs.jsx';
import { panel, toast } from '../ui/ui.js';

function Record({ item, document, close }) {
  const [copied, setCopied] = useState(false);
  const accepted = item.decision === 'accepted';
  return (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>{accepted ? 'Signed agreement' : 'Declined agreement'}</h2>
      </SideHead>
      <div className={`notice ${accepted ? '' : 'warn'}`}>
        {`${item.name || item.email} ${accepted ? 'accepted' : 'declined'} version ${item.version} on ${fmt(item.at)}.`}
      </div>
      <RichView text={item.text} />
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button
          type="button"
          className="btn"
          onClick={async () => {
            await copyText(document);
            setCopied(true);
          }}
        >
          {copied ? 'Copied ✓' : 'Copy'}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([document], { type: 'text/plain' }));
            const link = window.document.createElement('a');
            link.href = url;
            link.download = `agreement-${item.email}-${item.at.slice(0, 10)}.txt`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
          }}
        >
          Download
        </button>
        <button type="button" className="btn" onClick={() => window.print()}>
          Print
        </button>
        <button type="button" className="btn p" onClick={() => close()}>
          Close
        </button>
      </div>
    </>
  );
}
async function consentRecord(id) {
  const { consent: item, document } = await api('GET', `/api/agreements/${id}`);
  await panel((close) => <Record item={item} document={document} close={close} />);
}

function Show({ ag, close }) {
  return (
    <div className="ag-show">
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>{ag.title}</h2>
        <span className="pill info">{`Version ${ag.version}`}</span>
      </SideHead>
      <RichView text={ag.text} className="ag-read" />
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn p" onClick={() => close()}>
          Close
        </button>
      </div>
    </div>
  );
}

function Edit({ data, close }) {
  const [title, setTitle] = useState(data.agreement.title);
  const text = useRef(null);
  return (
    <>
      <SideHead close={close}>
        <h2 style={{ margin: 0 }}>Edit the agreement</h2>
      </SideHead>
      <div className="notice warn">
        Saving a change makes a new version. Every sales partner must read and sign it again before
        they can use the Console. Signatures already given are kept.
      </div>
      <Field label="Title">
        <input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} />
      </Field>
      <div className="small" style={{ fontWeight: 600, margin: '14px 0 6px' }}>
        Text
      </div>
      <RichEditor ref={text} value={data.agreement.text} fields={[['{company}', 'Your company']]} />
      <p className="small muted">
        {`Write {company} where your business name should appear${data.company ? ` (now: ${data.company})` : ' (set it in Setup → Billing and emails)'}.`}
      </p>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setTitle(data.defaultAgreement.title);
            text.current.set(data.defaultAgreement.text);
          }}
        >
          Start from the template
        </button>
        <span className="row">
          <button type="button" className="btn" onClick={() => close()}>
            Cancel
          </button>
          <button
            type="button"
            className="btn p"
            onClick={async () => {
              try {
                await api('PUT', '/api/agreements', { title, text: text.current.get() });
                close(true);
                toast('Saved. Sales partners must sign the new version.');
              } catch (error) {
                await failBox(error);
              }
            }}
          >
            Save new version
          </button>
        </span>
      </div>
    </>
  );
}

// the text sales partners sign, and every signature kept
export default function Agreements() {
  const state = usePage(() => api('GET', '/api/agreements'));
  const wait = pending(state);
  if (wait) return wait;
  const { data } = state;
  const ag = data.agreement;
  return (
    <>
      <div className="head">
        <div>
          <h1>Agreements</h1>
          <p className="lead">
            Sales partners must accept this agreement before they can use the Console. Every answer
            is kept here as an electronic signature.
          </p>
        </div>
        <span className="sp" />
        <button
          type="button"
          className="btn p"
          onClick={async () => {
            if (await panel((close) => <Edit data={data} close={close} />, true)) refresh();
          }}
        >
          Edit the agreement
        </button>
      </div>
      <div className="card ag-card" data-testid="agreement-card">
        <div className="ag-main">
          <h2 style={{ margin: 0 }}>{ag.title}</h2>
          <span className="muted small">
            {`${plural(ag.text.trim().split(/\s+/).length, 'word')} · the version every sales partner signs`}
          </span>
        </div>
        <span className="pill info">{`Version ${ag.version}`}</span>
        <button
          type="button"
          className="btn"
          data-testid="show-agreement"
          onClick={() => panel((close) => <Show ag={ag} close={close} />)}
        >
          Show agreement
        </button>
        {ag.custom ? null : (
          <div className="notice warn ag-warn">
            This is a general template, not legal advice. Have a lawyer review it and edit it to fit
            your business before you rely on it.
          </div>
        )}
      </div>
      <div className="card">
        <h2>Signed agreements</h2>
        {data.consents.length ? (
          <table>
            <tbody>
              <tr>
                {['Person', 'Signed as', 'Answer', 'Version', 'When', ''].map((item, index) => (
                  <th key={item || index}>{item}</th>
                ))}
              </tr>
              {data.consents.map((consent) => (
                <tr
                  key={consent.id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => consentRecord(consent.id)}
                >
                  <td>
                    <b>{consent.email}</b>
                  </td>
                  <td>{consent.name || <span className="muted">none</span>}</td>
                  <td>
                    <span className={`pill ${consent.decision === 'accepted' ? 'ok' : 'bad'}`}>
                      {consent.decision === 'accepted' ? 'Accepted' : 'Declined'}
                    </span>
                  </td>
                  <td>
                    {`v${consent.version}`}
                    {consent.current ? '' : <span className="muted"> (old)</span>}
                  </td>
                  <td>{fmt(consent.at)}</td>
                  <td>
                    <button type="button" className="btn s">
                      Open
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            Nothing signed yet. When a sales partner signs in for the first time, their answer
            appears here.
          </p>
        )}
      </div>
    </>
  );
}
