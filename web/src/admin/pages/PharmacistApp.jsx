import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import useTabParam from '../../shared/hooks/useTabParam.js';
import { pharmacistApi } from '../../shared/api/rxApi.js';
import { ConfirmProvider } from '../../shared/components/ui/Confirm.jsx';
import RxQueue from '../components/rx/RxQueue.jsx';
import RxRegister from '../components/rx/RxRegister.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { ErrorMessage, PageSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import { useAuth } from '../../shared/context/AuthContext.jsx';
import ModeToggle from '../../shared/components/ui/ModeToggle.jsx';
import { useAdminArea } from '../hooks/useAdminArea.js';
import '../../shared/components/rx/rx.css';
import { staffRedirect } from '../../shared/lib/roleHome.js';

// The screen a pharmacist sees after signing in: the prescription queue and the register. Nothing else.
export default function PharmacistApp() {
  useAdminArea();
  const { user, loading, logout } = useAuth();
  const [me, setMe] = useState(null);
  const [tab, setTab] = useTabParam(['queue', 'register']);
  const [error, setError] = useState('');
  useEffect(() => {
    if (user?.role === 'pharmacist')
      pharmacistApi
        .me()
        .then(setMe)
        .catch((failure) => setError(failure.message));
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (loading) return <PageSkeleton />;
  const away = staffRedirect(user, 'pharmacist', '/pharmacist');
  if (away) return <Navigate to={away} replace />;
  return (
    <ConfirmProvider>
      <div className="admin-main" style={{ maxWidth: 980, margin: '0 auto', padding: 16 }}>
        <header
          className="row between rx-noprint"
          style={{ marginBottom: 12, alignItems: 'center' }}
        >
          <div>
            <h1 style={{ margin: 0 }}>Prescriptions</h1>
            <span className="muted">{user.name}</span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <ModeToggle className="btn btn-ghost btn-sm" label />
            <Link className="btn btn-ghost btn-sm" to="/">
              View store
            </Link>
            <Button size="sm" variant="ghost" onClick={logout}>
              Log out
            </Button>
          </div>
        </header>
        <ErrorMessage message={error} />
        {!me ? (
          error ? null : (
            <PageSkeleton />
          )
        ) : (
          <>
            <div className="rx-noprint">
              <Segmented
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'queue', label: 'Review' },
                  { value: 'register', label: 'Register' },
                ]}
              />
            </div>
            <div style={{ marginTop: 14 }}>
              {tab === 'queue' ? (
                <RxQueue validDays={me.valid_days} defaultDays={me.default_days} />
              ) : (
                <RxRegister />
              )}
            </div>
          </>
        )}
      </div>
    </ConfirmProvider>
  );
}
