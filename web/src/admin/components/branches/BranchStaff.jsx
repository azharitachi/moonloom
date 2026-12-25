import { useEffect, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage, TableSkeleton } from '../../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { useConfirm } from '../../../shared/components/ui/Confirm.jsx';

// Logins for the people who work at this branch. They see only this branch's orders and stock, at /branch.
export default function BranchStaff({
  branch,
  onChanged,
  api = adminApi.branches,
  where = 'branch',
}) {
  const [list, setList] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [reset, setReset] = useState(null); // { id, password }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const load = () =>
    api
      .staff(branch.id)
      .then((result) => setList(result.items))
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    load();
  }, [branch.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.addStaff(branch.id, form);
      toast('Login created');
      setForm({ name: '', email: '', phone: '', password: '' });
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (place) => {
    if (
      !(await confirm({
        title: `Remove ${place.name}?`,
        text: 'They will no longer be able to sign in.',
        confirmLabel: 'Remove login',
        danger: true,
      }))
    )
      return;
    try {
      await api.removeStaff(branch.id, place.id);
      toast('Login removed');
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    }
  };
  const savePassword = async () => {
    try {
      await api.staffPassword(branch.id, reset.id, reset.password);
      toast('Password changed');
      setReset(null);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <p className="muted">
        Give each person their own login. They sign in on the normal Log in page and land on their
        own screen.
      </p>
      <ErrorMessage message={error} />
      {!list ? (
        <TableSkeleton />
      ) : list.length === 0 ? (
        <p className="muted">No logins yet.</p>
      ) : (
        <ul className="osum-lines">
          {list.map((item) => (
            <li key={item.id}>
              <span className="grow">
                <strong>{item.name}</strong>
                <br />
                <span className="muted">
                  {item.email}
                  {item.phone ? ` · ${item.phone}` : ''}
                </span>
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setReset({ id: item.id, password: '' })}
              >
                New password
              </Button>
              <Button size="sm" variant="ghost" onClick={() => remove(item)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      {reset && (
        <div className="card stack">
          <Field
            label="New password"
            type="text"
            autoComplete="off"
            minLength={8}
            value={reset.password}
            onChange={(event) => setReset({ ...reset, password: event.target.value })}
            hint="At least 8 characters. Tell the person in private."
          />
          <div className="row">
            <Button variant="ghost" className="grow" onClick={() => setReset(null)}>
              Cancel
            </Button>
            <Button className="grow" disabled={reset.password.length < 8} onClick={savePassword}>
              Change password
            </Button>
          </div>
        </div>
      )}
      <form className="card form-grid" onSubmit={add}>
        <h3 className="card-title">Add a login</h3>
        <Field
          label="Name"
          maxLength={80}
          required
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
        />
        <Field
          label="Email"
          type="email"
          required
          value={form.email}
          onChange={(event) => setForm({ ...form, email: event.target.value })}
        />
        <Field
          label="Phone"
          phone
          optional
          value={form.phone}
          onChange={(event) => setForm({ ...form, phone: event.target.value })}
        />
        <Field
          label="Password"
          type="text"
          autoComplete="off"
          minLength={8}
          required
          value={form.password}
          onChange={(event) => setForm({ ...form, password: event.target.value })}
          hint="At least 8 characters."
        />
        <Button loading={busy}>Add login</Button>
      </form>
    </div>
  );
}
