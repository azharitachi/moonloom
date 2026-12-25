import { adminApi } from '../../api/adminApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { TableSkeleton } from '../../../shared/components/ui/Feedback.jsx';
import Section from '../appearance/Section.jsx';

export default function EmailLog() {
  const { data, loading, reload } = useFetch(() => adminApi.email.log(), []);
  const items = data?.items || [];
  return (
    <Section title="Recent emails" hint="The latest 200 attempts.">
      <button type="button" className="btn btn-ghost btn-sm" onClick={reload}>
        Refresh
      </button>
      {loading ? (
        <TableSkeleton />
      ) : !items.length ? (
        <p className="muted">Nothing sent yet.</p>
      ) : (
        <ul className="em-log">
          {items.map((item) => (
            <li key={item.id}>
              <span className={`em-dot ${item.status}`} title={item.status} />
              <div>
                <b>{item.subject}</b>
                <br />
                <span className="muted">
                  {item.to_email} · {new Date(item.created_at).toLocaleString()}
                  {item.error ? ` · ${item.error}` : ''}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
