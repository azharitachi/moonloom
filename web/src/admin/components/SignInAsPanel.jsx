import { useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import { switchTo } from '../../shared/api/client.js';
import { homeFor } from '../../shared/lib/roleHome.js';
import Button from '../../shared/components/ui/Button.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';

// The owner picks one of their own people and works as them: same screens, same limits. A bar stays on screen with a way back.
export default function SignInAsPanel({ open, onClose }) {
  const confirm = useConfirm();
  const [groups, setGroups] = useState(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => {
    if (!open) return;
    setGroups(null);
    setError('');
    adminApi.signInAs
      .list()
      .then((result) => setGroups(result.groups))
      .catch((failure) => setError(failure.message));
  }, [open]);
  const find = query.trim().toLowerCase();
  const shown = (groups || [])
    .map((group) => ({
      ...group,
      people: group.people.filter((person) =>
        `${person.name} ${person.email} ${person.place}`.toLowerCase().includes(find),
      ),
    }))
    .filter((group) => group.people.length);
  async function start(person, group) {
    const sure = await confirm({
      title: `Sign in as ${person.name}?`,
      text: `You will see exactly what ${person.name} sees, and can do what they can do. Everything you do is recorded as done by you. Use "Return to my account" at the bottom of the screen to come back.`,
      confirmLabel: 'Sign in as them',
    });
    if (!sure) return;
    setBusy(person.id);
    setError('');
    try {
      const result = await adminApi.signInAs.start(person.id);
      switchTo(result.token);
      window.location.assign(homeFor(result.user.role));
    } catch (failure) {
      setError(failure.message || `Could not sign in as a ${group.label.toLowerCase()}.`);
      setBusy('');
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Sign in as…" variant="drawer">
      <div className="stack" style={{ gap: 14 }} data-testid="signin-as">
        <p className="muted" style={{ margin: 0 }}>
          Work as one of your people to see their screen or help them. You can return to your own
          account at any time.
        </p>
        {error && (
          <Callout tone="danger" title="Could not do that">
            {error}
          </Callout>
        )}
        <input
          className="input"
          type="search"
          placeholder="Search by name, email or place"
          aria-label="Search people"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {groups === null && !error && <p className="muted">Loading…</p>}
        {groups && groups.every((group) => !group.people.length) && (
          <p className="muted">
            There is nobody to sign in as yet. Add team members, branch or warehouse managers,
            cashiers or pharmacists first.
          </p>
        )}
        {shown.map((group) => (
          <section key={group.role} className="stack" style={{ gap: 6 }}>
            <h3 style={{ margin: 0, fontSize: '0.95rem' }}>{group.label}</h3>
            <ul className="osum-lines" data-testid={`signin-as-${group.role}`}>
              {group.people.map((person) => (
                <li key={person.id}>
                  <span className="grow">
                    <b>{person.name}</b>
                    <br />
                    <span className="muted">
                      {person.place ? `${person.place} · ` : ''}
                      {person.email}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="soft"
                    disabled={!!busy}
                    onClick={() => start(person, group)}
                    data-testid="signin-as-go"
                  >
                    {busy === person.id ? 'Opening…' : 'Sign in as'}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
