import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useAuth } from '../../../shared/context/AuthContext.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';

// "Tell me when it launches" for an upcoming or sold-out product. Only for signed-in shoppers: we email the address on their account.
export default function NotifyForm({ slug, restock = false }) {
  const { user } = useAuth();
  const where = useLocation();
  const [state, setState] = useState('idle'); // idle | busy | done
  const [error, setError] = useState('');
  const title = restock ? 'Tell me when it is back in stock' : 'Tell me when it launches';

  if (!user) {
    return (
      <div className="notify">
        <strong>{title}</strong>
        <p className="muted">Sign in and we will email you.</p>
        <Link className="btn btn-primary" to={`/login?next=${encodeURIComponent(where.pathname)}`}>
          Sign in to get notified
        </Link>
      </div>
    );
  }
  const submit = async (event) => {
    event.preventDefault();
    setState('busy');
    setError('');
    try {
      await catalogApi.notify(slug);
      setState('done');
    } catch (err) {
      setError(err.message);
      setState('idle');
    }
  };
  if (state === 'done')
    return (
      <p className="notify-done" role="status">
        Thanks. We will email {user.email}{' '}
        {restock ? 'when it is back in stock' : 'when it launches'}.
      </p>
    );
  return (
    <form className="notify" onSubmit={submit}>
      <ErrorMessage message={error} />
      <strong>{title}</strong>
      <p className="muted">We will email {user.email}.</p>
      <Button type="submit" disabled={state === 'busy'}>
        {state === 'busy' ? 'Saving…' : 'Notify me'}
      </Button>
    </form>
  );
}
