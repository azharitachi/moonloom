import React, { useEffect, useRef, useState } from 'react';
import { dialog, isSideOpen, panel } from './ui.js';

// The close button and title at the top of a side panel.
export function SideHead({ close, children }) {
  return (
    <div className="sidehd">
      {children}
      <button type="button" className="x" title="Close" aria-label="Close" onClick={() => close()}>
        ✕
      </button>
    </div>
  );
}

export const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    document.body.append(area);
    area.value = text;
    area.select();
    document.execCommand('copy');
    area.remove();
  }
};

export const confirmBox = (title, text, label = 'Continue', danger = false) =>
  dialog((close) => (
    <>
      <h2>{title}</h2>
      <div className="muted">{text}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close(false)}>
          Cancel
        </button>
        <button
          type="button"
          className={`btn ${danger ? 'd' : 'p'}`}
          onClick={() => close(true)}
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
        >
          {label}
        </button>
      </div>
    </>
  ));

export const failBox = (error) =>
  error?.sent
    ? Promise.resolve() // already told: it was sent for approval
    : dialog((close) => (
        <>
          <h2>That did not work</h2>
          <div className="notice bad" style={{ whiteSpace: 'pre-wrap' }}>
            {error.message}
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn p" onClick={() => close()}>
              OK
            </button>
          </div>
        </>
      ));

function SecretBox({ title, text, lines, close }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <h2>{title}</h2>
      <div className="notice warn">{text}</div>
      <div className="cred">{lines}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button
          type="button"
          className="btn"
          onClick={async () => {
            await copyText(lines);
            setCopied(true);
          }}
        >
          {copied ? 'Copied ✓' : 'Copy'}
        </button>
        <button type="button" className="btn p" onClick={() => close()}>
          Done
        </button>
      </div>
    </>
  );
}
export const showSecret = (title, text, lines) =>
  dialog((close) => <SecretBox title={title} text={text} lines={lines} close={close} />);

// The second step of adding or updating a store: type the 6-digit code that was emailed. `run(confirm)` sends the request again;
// a wrong code keeps the panel open with the reason. Closing it cancels (nothing happens).
function CodeBox({ info, run, close, asPanel, onDone, onFail }) {
  const [code, setCode] = useState('');
  const [bad, setBad] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  useEffect(() => {
    const timer = setTimeout(() => input.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, []);
  const go = async () => {
    setBusy(true);
    setBad('');
    try {
      const result = await run({ id: info.id, code });
      close(true);
      onDone(result);
    } catch (error) {
      if (error.code === 'code_wrong' && /not right/.test(error.message)) {
        setBad(error.message);
        setBusy(false);
        input.current?.select();
        return;
      }
      close(true);
      onFail(error);
    }
  };
  const ready = code.length === 6 && !busy;
  const title = <h2 style={{ margin: 0 }}>Enter the code from your email</h2>;
  return (
    <>
      {asPanel ? <SideHead close={close}>{title}</SideHead> : title}
      <p className="muted">
        We sent a 6-digit code to {info.sentTo}. It works once and for 10 minutes. This extra step
        keeps a store safe even if someone gets hold of your session.
      </p>
      <input
        ref={input}
        value={code}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="6-digit code"
        aria-label="The 6-digit code from your email"
        data-testid="stepup-code"
        style={{ letterSpacing: 6, fontSize: 22, textAlign: 'center' }}
        onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && ready) go();
        }}
      />
      {bad ? <div className="notice bad">{bad}</div> : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => close(false)}>
          Cancel
        </button>
        <button
          type="button"
          className="btn p"
          disabled={!ready}
          data-testid="stepup-go"
          onClick={go}
        >
          Confirm
        </button>
      </div>
    </>
  );
}
export function askForCode(info, run) {
  return new Promise((resolve, reject) => {
    // an open side panel is not replaced: the code box then opens as a small dialog on top
    const asPanel = !isSideOpen();
    const render = (close) => (
      <CodeBox
        info={info}
        run={run}
        close={close}
        asPanel={asPanel}
        onDone={resolve}
        onFail={reject}
      />
    );
    const shown = asPanel ? panel(render) : dialog(render);
    shown.then(
      (value) => value !== true && reject(Object.assign(new Error('Cancelled.'), { sent: true })),
    ); // closed without confirming: nothing happens
  });
}
