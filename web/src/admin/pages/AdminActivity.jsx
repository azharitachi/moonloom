import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage, FormSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Select from '../../shared/components/ui/Select.jsx';
import { formatDateTime } from '../../shared/lib/format.js';

const PAGE = 50;
const ROLE_LABEL = {
  admin: 'Owner',
  branch: 'Branch manager',
  warehouse: 'Warehouse manager',
  cashier: 'Cashier',
  pharmacist: 'Pharmacist',
};
const roleLabel = (role) => ROLE_LABEL[role] || (role ? role.replace(/_/g, ' ') : '');
const DAYS = [
  { value: '', label: 'Any time' },
  { value: '1', label: 'Last 24 hours' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
];

// The two or three values that say what was changed, e.g. "status: shipped".
const detailText = (detail) =>
  detail
    ? Object.entries(detail)
        .slice(0, 4)
        .map(([key, value]) => `${key.replace(/_/g, ' ')}: ${value}`)
        .join(' · ')
    : '';

// Who did what: every change made by the owner and the staff, newest first.
export default function AdminActivity() {
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(false);
  const [users, setUsers] = useState([]);
  const [entities, setEntities] = useState([]);
  const [user, setUser] = useState('');
  const [entity, setEntity] = useState('');
  const [days, setDays] = useState('');
  const [query, setQuery] = useState('');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (offset) => {
      setBusy(true);
      setError('');
      try {
        const activity = await adminApi.activity({
          user,
          entity,
          q: query,
          from: days ? new Date(Date.now() - Number(days) * 86400000).toISOString() : '',
          limit: PAGE,
          offset,
        });
        setRows((old) => (offset ? [...(old || []), ...activity.items] : activity.items));
        setMore(activity.more);
        setUsers(activity.users);
        setEntities(activity.entities);
      } catch (failure) {
        setError(failure.message);
      } finally {
        setBusy(false);
      }
    },
    [user, entity, query, days],
  );
  useEffect(() => {
    load(0);
  }, [load]);
  useEffect(() => {
    const currentSetTimeout = setTimeout(() => setQuery(typed.trim()), 350);
    return () => clearTimeout(currentSetTimeout);
  }, [typed]);

  return (
    <div className="stack" style={{ gap: 16 }} data-testid="activity-page">
      <PageHeader
        title="Activity"
        subtitle="Who changed what, and when. Kept for a year. Passwords and keys are never recorded."
      />
      <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ minWidth: 200 }}>
          <Select
            label="Person"
            value={user}
            onChange={setUser}
            options={[
              { value: '', label: 'Everyone' },
              ...users.map((currentUser) => ({ value: currentUser, label: currentUser })),
            ]}
          />
        </div>
        <div style={{ minWidth: 170 }}>
          <Select
            label="Area"
            value={entity}
            onChange={setEntity}
            options={[
              { value: '', label: 'Everything' },
              ...entities.map((currentEntity) => ({
                value: currentEntity,
                label: currentEntity.replace(/[-_]/g, ' '),
              })),
            ]}
          />
        </div>
        <div style={{ minWidth: 160 }}>
          <Select label="When" value={days} onChange={setDays} options={DAYS} />
        </div>
        <div style={{ flex: 1, minWidth: 180 }}>
          <Field
            label="Search"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            data-testid="activity-search"
          />
        </div>
      </div>
      <ErrorMessage message={error} />
      {!rows && !error ? (
        <FormSkeleton />
      ) : rows && rows.length === 0 ? (
        <p className="muted" data-testid="activity-empty">
          Nothing recorded for these filters yet.
        </p>
      ) : (
        <div className="card stack" style={{ gap: 0, padding: 0 }} data-testid="activity-list">
          {(rows || []).map((row) => (
            <div
              key={row.id}
              className="stack"
              style={{ gap: 2, padding: '10px 14px', borderBottom: '1px solid var(--line, #eee)' }}
              data-testid="activity-row"
            >
              <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
                <strong>{row.summary}</strong>
                <span className="muted">{formatDateTime(row.at)}</span>
              </div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span>{row.user_email || 'System'}</span>
                {row.role && <Badge tone="info">{roleLabel(row.role)}</Badge>}
                {row.entity_id && (
                  <span className="muted">#{String(row.entity_id).slice(0, 8)}</span>
                )}
              </div>
              {detailText(row.detail) && <span className="muted">{detailText(row.detail)}</span>}
            </div>
          ))}
        </div>
      )}
      {more && (
        <div className="row">
          <Button
            variant="soft"
            loading={busy}
            onClick={() => load(rows.length)}
            data-testid="activity-more"
          >
            Show older
          </Button>
        </div>
      )}
    </div>
  );
}
