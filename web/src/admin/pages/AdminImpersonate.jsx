import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { authApi } from '../../shared/api/authApi.js';
import { setToken } from '../../shared/api/client.js';
import { Spinner } from '../../shared/components/ui/Feedback.jsx';

// The code is read from the address once and exchanged once, however many times React runs the effect (it runs it twice in
// development). A second run would find the address already cleaned and wrongly say the link is incomplete while the first
// one, still waiting for the store, goes on to succeed.
let exchange = null;
function exchangeOnce() {
  exchange ||= (() => {
    const code = new URLSearchParams(window.location.hash.slice(1)).get('code');
    window.history.replaceState(null, '', window.location.pathname); // the code is single-use, but it should not sit in the address bar
    if (!code)
      return Promise.reject(
        new Error('This link is not complete. Open the store from the Console again.'),
      );
    return authApi.impersonate(code).then((result) => {
      setToken(result.token);
      return result;
    });
  })();
  return exchange;
}

// The Console opens the store here: the one-time code in the address "#" part becomes a sign-in as the store admin.
export default function AdminImpersonate() {
  const [error, setError] = useState('');
  useEffect(() => {
    exchangeOnce()
      .then(() => window.location.replace('/admin'))
      .catch((failure) => setError(failure.message || 'Could not sign in.'));
  }, []);
  if (!error) return <Spinner />;
  return (
    <div style={{ maxWidth: 420, margin: '20vh auto', padding: 24, textAlign: 'center' }}>
      <h1 style={{ fontSize: '1.3rem' }}>Could not open the admin</h1>
      <p className="muted">{error}</p>
      <Link to="/admin/login">Go to the admin sign-in</Link>
    </div>
  );
}
