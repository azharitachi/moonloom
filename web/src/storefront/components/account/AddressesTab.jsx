import { useState } from 'react';
import { accountApi } from '../../api/accountApi.js';
import HeaderActions from './HeaderActions.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { useConfirm } from '../../../shared/components/ui/Confirm.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';

const BLANK = { label: 'Home', name: '', phone: '', address: '', city: '', is_default: false };

export default function AddressesTab({ addresses, max, user, onChanged }) {
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const set = (patch) => setEditing((previousEditing) => ({ ...previousEditing, ...patch }));

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (editing.id) await accountApi.updateAddress(editing.id, editing);
      else await accountApi.addAddress(editing);
      toast('Address saved');
      setEditing(null);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const makeDefault = async (currentEditing) => {
    try {
      await accountApi.updateAddress(currentEditing.id, { ...currentEditing, is_default: true });
      toast(`${currentEditing.label} is now your preferred address`);
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };
  const remove = async (currentEditing) => {
    if (
      !(await confirm({
        title: `Delete “${currentEditing.label}”?`,
        text: 'This address is removed from your account. Past orders are not affected.',
        confirmLabel: 'Delete address',
        danger: true,
      }))
    )
      return;
    try {
      await accountApi.removeAddress(currentEditing.id);
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="stack" style={{ gap: 12 }}>
      <ErrorMessage message={!editing ? error : ''} />
      {addresses.map((address) => (
        <article key={address.id} className="card addr">
          <div className="row between">
            <strong>
              {address.label}
              {!!address.is_default && (
                <span className="badge badge-confirmed" style={{ marginLeft: 8 }}>
                  Preferred
                </span>
              )}
            </strong>
            <span className="row" style={{ gap: 0 }}>
              <button
                type="button"
                className="icon-btn"
                aria-label="Edit address"
                onClick={() => setEditing(address)}
              >
                <Icon name="edit" />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="Delete address"
                onClick={() => remove(address)}
              >
                <Icon name="trash" />
              </button>
            </span>
          </div>
          <p className="muted">
            {address.name} · {address.phone}
            <br />
            {address.address}, {address.city}
          </p>
          {!address.is_default && (
            <Button variant="ghost" size="sm" onClick={() => makeDefault(address)}>
              Make preferred
            </Button>
          )}
        </article>
      ))}
      {!addresses.length && (
        <div className="card muted center">No saved addresses. Add one to check out faster.</div>
      )}
      {addresses.length < max && (
        <HeaderActions>
          <Button
            onClick={() => setEditing({ ...BLANK, name: user.name, phone: user.phone || '' })}
          >
            <Icon name="plus" /> Add address
          </Button>
        </HeaderActions>
      )}
      <Sheet
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit address' : 'New address'}
        variant="drawer"
        footer={
          <>
            <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" form="address-form" loading={busy}>
              Save address
            </Button>
          </>
        }
      >
        {editing && (
          <form id="address-form" className="stack" onSubmit={save}>
            <Field
              label="Label"
              value={editing.label}
              maxLength={30}
              onChange={(event) => set({ label: event.target.value })}
              placeholder="Home, Office…"
              required
            />
            <Field
              label="Full name"
              maxLength={limits.personName}
              value={editing.name}
              onChange={(event) => set({ name: event.target.value })}
              required
            />
            <Field
              label="Phone"
              maxLength={limits.phone}
              value={editing.phone}
              phone
              onChange={(event) => set({ phone: event.target.value })}
              required
            />
            <Field
              label="Address"
              maxLength={limits.address}
              value={editing.address}
              onChange={(event) => set({ address: event.target.value })}
              required
            />
            <Field
              label="City"
              maxLength={limits.city}
              value={editing.city}
              onChange={(event) => set({ city: event.target.value })}
              required
            />
            <div className="row between">
              <strong>Preferred address</strong>
              <Switch
                label="Default"
                checked={editing.is_default}
                onChange={(value) => set({ is_default: value })}
              />
            </div>
            <ErrorMessage message={error} />
          </form>
        )}
      </Sheet>
    </div>
  );
}
