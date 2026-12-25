import { useState } from 'react';
import { accountApi } from '../../api/accountApi.js';
import Icon from '../../../shared/components/ui/Icon.jsx';
import FormSection from '../../../shared/components/ui/FormSection.jsx';
import SaveBar from '../../../shared/components/ui/SaveBar.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import HeaderActions from './HeaderActions.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';

export default function ProfileTab({ user, onChanged }) {
  const [form, setForm] = useState({ name: user.name, phone: user.phone || '' });
  const [pw, setPw] = useState({ current: '', next: '' });
  const [error, setError] = useState('');
  const [pwError, setPwError] = useState('');
  const [busy, setBusy] = useState('');
  const [changing, setChanging] = useState(false); // the password panel
  const dirty = form.name !== user.name || form.phone !== (user.phone || '');
  const toast = useToast();

  const saveProfile = async (event) => {
    event.preventDefault();
    setBusy('p');
    setError('');
    try {
      await accountApi.saveProfile(form);
      toast('Profile saved');
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };
  const savePw = async (event) => {
    event.preventDefault();
    setBusy('w');
    setPwError('');
    try {
      await accountApi.changePassword(pw);
      setPw({ current: '', next: '' });
      toast('Password changed');
      setChanging(false);
    } catch (err) {
      setPwError(err.message);
    } finally {
      setBusy('');
    }
  };
  return (
    <>
      <HeaderActions>
        <Button variant="ghost" onClick={() => setChanging(true)}>
          <Icon name="lock" /> Change password
        </Button>
      </HeaderActions>
      <form className="stack" onSubmit={saveProfile}>
        <FormSection
          title="Your details"
          description="Used on your orders and to reach you about a delivery."
        >
          <Field
            label="Full name"
            maxLength={limits.personName}
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            required
          />
          <Field label="Email" value={user.email} disabled hint="Email can't be changed" />
          <Field
            label="Phone"
            maxLength={limits.phone}
            value={form.phone}
            phone
            onChange={(event) => setForm({ ...form, phone: event.target.value })}
          />
          <ErrorMessage message={error} />
        </FormSection>
        <SaveBar
          dirty={dirty}
          busy={busy === 'p'}
          label="Save details"
          onCancel={dirty ? () => setForm({ name: user.name, phone: user.phone || '' }) : undefined}
        />
      </form>
      <Sheet
        open={changing}
        onClose={() => setChanging(false)}
        title="Change password"
        variant="drawer"
        footer={
          <>
            <Button type="button" variant="ghost" onClick={() => setChanging(false)}>
              Cancel
            </Button>
            <Button type="submit" form="pw-form" loading={busy === 'w'}>
              Update password
            </Button>
          </>
        }
      >
        <form id="pw-form" className="stack" onSubmit={savePw}>
          <Field
            label="Current password"
            maxLength={limits.password.max}
            type="password"
            autoComplete="current-password"
            value={pw.current}
            onChange={(event) => setPw({ ...pw, current: event.target.value })}
            required
          />
          <Field
            label="New password"
            maxLength={limits.password.max}
            type="password"
            autoComplete="new-password"
            value={pw.next}
            onChange={(event) => setPw({ ...pw, next: event.target.value })}
            hint="At least 8 characters"
            required
          />
          <ErrorMessage message={pwError} />
        </form>
      </Sheet>
    </>
  );
}
