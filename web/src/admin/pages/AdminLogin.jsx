import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import LoginForm from '../../shared/components/account/LoginForm.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import SubscriptionEnded from '../components/SubscriptionEnded.jsx';
import { takeSignedOutNotice, useAuth } from '../../shared/context/AuthContext.jsx';
import { useAdminArea } from '../hooks/useAdminArea.js';
import { useSite } from '../../shared/hooks/useSettings.js';
import { homeFor } from '../../shared/lib/roleHome.js';
import { getEnded, onEnded, setEnded } from '../../shared/lib/subscriptionStore.js';

export default function AdminLogin() {
  useAdminArea();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const site = useSite();
  const [denied, setDenied] = useState(false);
  const [signedOut] = useState(takeSignedOutNotice);
  const [ended, setEndedState] = useState(getEnded());
  useEffect(() => onEnded(() => setEndedState(getEnded())), []);
  return (
    <div className="login-page">
      <div className="login-card">
        <span className="adm-mark lg">{site.brand.mark}</span>
        {ended ? (
          <SubscriptionEnded info={ended} onRetry={() => setEnded(null)} />
        ) : (
          <>
            <h1>Sign in to admin</h1>
            <p className="login-sub">
              Manage products, orders and how {site.brand.name} looks. Use the admin email and
              password you were given.
            </p>
            {signedOut && (
              <Callout tone="warn" title="You were signed out">
                {signedOut === 'idle'
                  ? 'Nothing was touched for 30 minutes, so we signed you out to keep the store safe. Sign in again to carry on.'
                  : 'Your sign-in ended after 30 minutes without use. Sign in again to carry on.'}
              </Callout>
            )}
            {denied && (
              <Callout tone="danger" title="This account is not an admin">
                Sign in with an administrator account, or ask the store owner to upgrade yours.
              </Callout>
            )}
            <LoginForm
              forgotTo="/admin/forgot-password"
              onError={(err) => err.details?.code === 'subscription_expired'} // the panel above explains it
              onSuccess={(user) => {
                if (user.role === 'customer') {
                  logout();
                  setDenied(true);
                  return;
                }
                navigate(homeFor(user.role), { replace: true }); // staff go to their own screen, not back here
              }}
            />
          </>
        )}
        <a className="login-back" href="/">
          ← Back to the store
        </a>
      </div>
    </div>
  );
}
