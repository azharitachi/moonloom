import { useCallback, useEffect, useRef, useState } from 'react';
import Sheet from '../ui/Sheet.jsx';
import Button from '../ui/Button.jsx';
import Field from '../ui/Field.jsx';
import { ErrorMessage, Spinner } from '../ui/Feedback.jsx';
import './inbox.css';

const BODY_MAX = 2000;
const REFRESH_MS = 15000;
export const ago = (iso) => {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

// One conversation in a side panel: the messages, a box to answer, and (for staff) close / reopen.
//   me: 'customer' | 'staff' (which side is looking)   load(id) / send(id, text) return { thread }
//   actions(thread, reload): extra buttons for the footer   onChanged(): tell the list to refresh
// While it is open the conversation is fetched again every 15 seconds, so replies appear without a reload.
export default function ThreadPanel({ id, me, load, send, title, actions, onClose, onChanged }) {
  const [thread, setThread] = useState(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  const known = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const res = await load(id);
      setThread(res.thread);
      window.dispatchEvent(new Event('moonloom:inbox'));
    } catch (problem) {
      setError(problem.message);
    }
  }, [id, load]);

  useEffect(() => {
    setThread(null);
    setText('');
    setError('');
    known.current = 0;
    if (!id) return undefined;
    refresh();
    const timer = setInterval(() => document.visibilityState !== 'hidden' && refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [id, refresh]);

  useEffect(() => {
    const count = thread?.messages.length || 0;
    if (count !== known.current) {
      known.current = count;
      end.current?.scrollIntoView({ block: 'end' });
    }
  }, [thread]);

  async function submit(event) {
    event.preventDefault();
    if (!text.trim()) {
      setError('Write a message first');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await send(id, text.trim());
      setThread(res.thread);
      setText('');
      onChanged?.();
    } catch (problem) {
      setError(problem.message);
    }
    setBusy(false);
  }

  return (
    <Sheet
      open={!!id}
      onClose={onClose}
      variant="drawer"
      title={title || thread?.subject || 'Conversation'}
    >
      {!thread && !error && <Spinner />}
      {thread && (
        <div className="inbox-thread" data-testid="inbox-thread">
          <p className="muted inbox-meta">
            {me === 'staff' && thread.customer && (
              <>
                {thread.customer.name} · {thread.customer.email}
                {' · '}
              </>
            )}
            {thread.orderNumber && <>Order {thread.orderNumber} · </>}
            {thread.status === 'closed' ? 'Closed' : 'Open'}
          </p>
          <ol className="inbox-messages" aria-live="polite">
            {thread.messages.map((message) => (
              <li key={message.id} className={message.from === me ? 'mine' : 'theirs'}>
                <span className="inbox-who">
                  {message.from === me ? 'You' : message.name} · {ago(message.at)}
                </span>
                <p>{message.body}</p>
              </li>
            ))}
            <li ref={end} className="inbox-end" aria-hidden="true" />
          </ol>
          <form onSubmit={submit} className="stack" style={{ gap: 8 }}>
            <Field label={thread.status === 'closed' ? 'Write to reopen' : 'Your message'}>
              <textarea
                rows="3"
                maxLength={BODY_MAX}
                value={text}
                onChange={(event) => setText(event.target.value)}
                data-testid="inbox-reply"
              />
            </Field>
            <ErrorMessage message={error} />
            <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
              {actions?.(thread, refresh, onChanged)}
              <Button type="submit" loading={busy} data-testid="inbox-send">
                Send
              </Button>
            </div>
          </form>
        </div>
      )}
      {!thread && error && <ErrorMessage message={error} />}
    </Sheet>
  );
}
