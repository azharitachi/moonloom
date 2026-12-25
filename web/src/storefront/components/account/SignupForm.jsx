import { useState } from 'react';
import { useAuth } from '../../../shared/context/AuthContext.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';

export default function SignupForm({ onSuccess }) {
  const { register } = useAuth();
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const bind = (key) => ({
    value: form[key],
    onChange: (event) => setForm({ ...form, [key]: event.target.value }),
  });

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSuccess(await register(form));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card form-grid" onSubmit={submit}>
      <Field
        label="Full name"
        maxLength={limits.personName}
        required
        {...bind('name')}
        autoComplete="name"
      />
      <Field
        label="Email"
        maxLength={limits.email}
        type="email"
        inputMode="email"
        required
        {...bind('email')}
        autoComplete="email"
      />
      <Field
        label="Phone / WhatsApp"
        maxLength={limits.phone}
        phone
        {...bind('phone')}
        autoComplete="tel"
        required={!!(form.address || form.city)}
        optional={!(form.address || form.city)}
      />
      <Field
        label="Delivery address"
        optional
        maxLength={limits.address}
        {...bind('address')}
        autoComplete="street-address"
        placeholder="House, street, area"
        hint="Saved to your account so checkout is one tap."
        required={!!form.city}
      />
      <Field
        label="City"
        optional
        maxLength={limits.city}
        {...bind('city')}
        autoComplete="address-level2"
        required={!!form.address}
      />
      <Field
        label="Password"
        maxLength={limits.password.max}
        type="password"
        minLength={8}
        required
        hint="At least 8 characters"
        {...bind('password')}
        autoComplete="new-password"
      />
      <ErrorMessage message={error} />
      <Button block loading={busy}>
        Create account
      </Button>
    </form>
  );
}
