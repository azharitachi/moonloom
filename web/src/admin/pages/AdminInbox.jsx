import { useCallback, useState } from 'react';
import { staffInboxApi } from '../../shared/api/inboxApi.js';
import ThreadPanel, { ago } from '../../shared/components/inbox/ThreadPanel.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import { EmptyState, ErrorMessage, Spinner } from '../../shared/components/ui/Feedback.jsx';
import { useFetch } from '../../shared/hooks/useFetch.js';
import '../../shared/components/inbox/inbox.css';

// Every shopper conversation. "Needs reply" = the shopper wrote last.
const FILTERS = [
  { value: 'open', label: 'Open' },
  { value: 'closed', label: 'Closed' },
];

export default function AdminInbox() {
  const [status, setStatus] = useState('open');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState(null);
  const { data, error, reload } = useFetch(
    () => staffInboxApi.list({ status, q: search }),
    [status, search],
  );
  const load = useCallback((id) => staffInboxApi.get(id), []);
  const send = useCallback((id, text) => staffInboxApi.reply(id, text), []);

  if (data && data.enabled === false)
    return (
      <>
        <PageHeader title="Messages" />
        <Callout tone="info" title="Messages are not switched on">
          Shoppers cannot write to the store yet. Ask your eStore Operations contact to switch it
          on.
        </Callout>
      </>
    );

  return (
    <div className="stack" style={{ gap: 14 }}>
      <PageHeader
        title="Messages"
        subtitle={
          data?.retentionDays
            ? `Closed conversations are deleted after ${data.retentionDays} days.`
            : data
              ? 'Closed conversations are deleted straight away.'
              : ''
        }
      />
      <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <Segmented options={FILTERS} value={status} onChange={setStatus} />
        <input
          type="search"
          placeholder="Search name, email or subject"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Search messages"
          style={{ flex: 1, minWidth: 200 }}
        />
      </div>
      <ErrorMessage message={error} />
      {!data && !error && <Spinner />}
      {data && data.items.length === 0 && (
        <EmptyState
          icon="chat"
          title={status === 'open' ? 'Nothing waiting' : 'No closed conversations'}
          text="New shopper messages show up here."
        />
      )}
      {data && data.items.length > 0 && (
        <ul className="inbox-list card" data-testid="admin-inbox-list">
          {data.items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={`inbox-row${item.unread ? ' unread' : ''}`}
                onClick={() => setOpenId(item.id)}
              >
                <span className="dot" aria-label={item.unread ? 'New message' : undefined} />
                <span>
                  <b>{item.subject}</b>
                  <small>
                    {item.customer?.name} — {item.preview}
                  </small>
                </span>
                <small>{ago(item.lastMessageAt)}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      <ThreadPanel
        id={openId}
        me="staff"
        load={load}
        send={send}
        onClose={() => {
          setOpenId(null);
          reload();
        }}
        onChanged={reload}
        actions={(thread, refresh, changed) => (
          <Button
            type="button"
            variant="ghost"
            onClick={async () => {
              await (thread.status === 'closed'
                ? staffInboxApi.reopen(thread.id)
                : staffInboxApi.close(thread.id));
              refresh();
              changed?.();
            }}
          >
            {thread.status === 'closed' ? 'Reopen' : 'Close conversation'}
          </Button>
        )}
      />
    </div>
  );
}
