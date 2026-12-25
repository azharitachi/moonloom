import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { authApi } from '../../api/authApi.js';
import Button from '../ui/Button.jsx';
import Field from '../ui/Field.jsx';
import { ErrorMessage, Spinner } from '../ui/Feedback.jsx';
import { LIMITS as limits } from '../../lib/limits.js';

// "Forgot password": asks for the email and says the same thing whether or not an account exists.
export function ForgotPasswordForm({ loginTo }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await authApi.forgot(email);
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  if (sent)
    return (
      <div className="card stack" role="status" style={{ gap: 10 }}>
        <b>Check your email</b>
        <p className="muted">
          If {email} has an account, we have sent a link to choose a new password. It works once and
          expires in one hour. Look in your spam folder if it does not arrive in a few minutes.
        </p>
        <Link className="link" to={loginTo}>
          Back to log in
        </Link>
      </div>
    );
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
      <ErrorMessage message={error} />
      <Button block loading={busy}>
        Send reset link
      </Button>
      <Link className="link center" to={loginTo}>
        Back to log in
      </Link>
    </form>
  );
}

// The page the emailed link opens: checks the link, then asks for the new password twice.
export function ResetPasswordForm({ loginTo, forgotTo }) {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [state, setState] = useState('checking'); // checking | ready | bad | done
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    authApi
      .checkReset(token)
      .then(() => live && setState('ready'))
      .catch(() => live && setState('bad'));
    return () => {
      live = false;
    };
  }, [token]);
  const submit = async (event) => {
    event.preventDefault();
    if (password !== again) return setError('The two passwords are not the same');
    setBusy(true);
    setError('');
    try {
      await authApi.reset(token, password);
      setState('done');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  if (state === 'checking') return <Spinner label="Checking your link…" />;
  if (state === 'bad')
    return (
      <div className="card stack" role="alert" style={{ gap: 10 }}>
        <b>This link does not work</b>
        <p className="muted">It may have expired, or it was already used. Ask for a new one.</p>
        <Link className="link" to={forgotTo}>
          Send me a new link
        </Link>
      </div>
    );
  if (state === 'done')
    return (
      <div className="card stack" role="status" style={{ gap: 10 }}>
        <b>Password changed</b>
        <p className="muted">You can now log in with your new password.</p>
        <Link className="btn btn-primary" to={loginTo}>
          Log in
        </Link>
      </div>
    );
  return (
    <form className="card form-grid" onSubmit={submit}>
      <Field
        label="New password"
        hint={`At least ${limits.password.min} characters`}
        type="password"
        maxLength={limits.password.max}
        minLength={limits.password.min}
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        autoComplete="new-password"
      />
      <Field
        label="Repeat the new password"
        type="password"
        maxLength={limits.password.max}
        required
        value={again}
        onChange={(event) => setAgain(event.target.value)}
        autoComplete="new-password"
      />
      <ErrorMessage message={error} />
      <Button block loading={busy}>
        Save new password
      </Button>
    </form>
  );
}
