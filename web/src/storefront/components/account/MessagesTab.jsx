import { useCallback, useState } from 'react';
import { inboxApi } from '../../../shared/api/inboxApi.js';
import HeaderActions from './HeaderActions.jsx';
import ThreadPanel, { ago } from '../../../shared/components/inbox/ThreadPanel.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { EmptyState, ErrorMessage, Spinner } from '../../../shared/components/ui/Feedback.jsx';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import '../../../shared/components/inbox/inbox.css';

const TOPICS = [
  { value: 'order', label: 'An order' },
  { value: 'product', label: 'A product' },
  { value: 'other', label: 'Something else' },
];

// The shopper's conversations with the store. A new message opens in a side panel, like every other form.
export default function MessagesTab() {
  const toast = useToast();
  const { data, error, reload } = useFetch(() => inboxApi.list(), []);
  const [openId, setOpenId] = useState(null);
  const [composing, setComposing] = useState(false);
  const [form, setForm] = useState({ topic: 'order', orderNumber: '', subject: '', body: '' });
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const hasOpen = !!data?.items.some((item) => item.status === 'open');
  const load = useCallback((id) => inboxApi.get(id), []);
  const send = useCallback((id, text) => inboxApi.reply(id, text), []);

  async function create(event) {
    event.preventDefault();
    setBusy(true);
    setProblem('');
    try {
      const res = await inboxApi.create(form);
      setComposing(false);
      setForm({ topic: 'order', orderNumber: '', subject: '', body: '' });
      toast('Message sent');
      reload();
      setOpenId(res.thread.id);
    } catch (failure) {
      setProblem(failure.message);
    }
    setBusy(false);
  }

  return (
    <section className="stack" style={{ gap: 12 }} data-testid="messages-tab">
      {data && !hasOpen && (
        <HeaderActions>
          <Button onClick={() => setComposing(true)} data-testid="inbox-new">
            <Icon name="plus" /> New message
          </Button>
        </HeaderActions>
      )}
      <ErrorMessage message={error} />
      {!data && !error && <Spinner />}
      {data && data.items.length === 0 && (
        <EmptyState
          icon="chat"
          title="No messages yet"
          text="Ask the store about an order or a product. Replies appear here."
        />
      )}
      {data && data.items.length > 0 && (
        <ul className="inbox-list card">
          {data.items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={`inbox-row${item.unread ? ' unread' : ''}`}
                onClick={() => setOpenId(item.id)}
              >
                <span className="dot" aria-label={item.unread ? 'New reply' : undefined} />
                <span>
                  <b>{item.subject}</b>
                  <small>{item.preview}</small>
                </span>
                <small>
                  {item.status === 'closed' ? 'Closed · ' : ''}
                  {ago(item.lastMessageAt)}
                </small>
              </button>
            </li>
          ))}
        </ul>
      )}
      <ThreadPanel
        id={openId}
        me="customer"
        load={load}
        send={send}
        onClose={() => {
          setOpenId(null);
          reload();
        }}
        onChanged={reload}
      />
      <Sheet
        open={composing}
        onClose={() => setComposing(false)}
        variant="drawer"
        title="New message"
        footer={
          <>
            <Button type="button" variant="ghost" onClick={() => setComposing(false)}>
              Cancel
            </Button>
            <Button type="submit" form="message-form" loading={busy} data-testid="inbox-create">
              Send message
            </Button>
          </>
        }
      >
        <form id="message-form" onSubmit={create} className="stack" style={{ gap: 12 }}>
          <div className="stack" style={{ gap: 6 }}>
            <b>What is it about?</b>
            <Segmented
              options={TOPICS}
              value={form.topic}
              onChange={(topic) => setForm({ ...form, topic })}
            />
          </div>
          {form.topic === 'order' && (
            <Field label="Order number (optional)">
              <input
                value={form.orderNumber}
                onChange={(event) => setForm({ ...form, orderNumber: event.target.value })}
                placeholder="e.g. MM-1042"
                data-testid="inbox-order"
              />
            </Field>
          )}
          <Field label="Subject">
            <input
              maxLength={120}
              value={form.subject}
              onChange={(event) => setForm({ ...form, subject: event.target.value })}
              placeholder={
                form.topic === 'product'
                  ? 'e.g. Is the satin robe in size M?'
                  : 'e.g. Where is my order?'
              }
              data-testid="inbox-subject"
            />
          </Field>
          <Field label="Message">
            <textarea
              rows="5"
              maxLength={2000}
              value={form.body}
              onChange={(event) => setForm({ ...form, body: event.target.value })}
              data-testid="inbox-body"
            />
          </Field>
          <ErrorMessage message={problem} />
        </form>
      </Sheet>
    </section>
  );
}
