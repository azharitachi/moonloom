import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import Button from '../ui/Button.jsx';
import Field from '../ui/Field.jsx';
import { ErrorMessage } from '../ui/Feedback.jsx';
import { LIMITS as limits } from '../../lib/limits.js';

export default function LoginForm({ onSuccess, onError, forgotTo = '/forgot-password' }) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSuccess(await login({ email, password }));
    } catch (err) {
      if (onError?.(err)) return; // the caller shows its own message
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card form-grid" onSubmit={submit}>
      <Field
        label="Email"
        maxLength={limits.email}
        type="email"
        inputMode="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        autoComplete="email"
      />
      <Field
        label="Password"
        maxLength={limits.password.max}
        type="password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        autoComplete="current-password"
      />
      <Link className="link forgot-link" to={forgotTo}>
        Forgot your password?
      </Link>
      <ErrorMessage message={error} />
      <Button block loading={busy}>
        Log in
      </Button>
    </form>
  );
}
