import {
  ForgotPasswordForm,
  ResetPasswordForm,
} from '../../shared/components/account/PasswordForms.jsx';
import { useAdminArea } from '../hooks/useAdminArea.js';
import { useSite } from '../../shared/hooks/useSettings.js';

function Shell({ title, sub, children }) {
  useAdminArea();
  const site = useSite();
  return (
    <div className="login-page">
      <div className="login-card">
        <span className="adm-mark lg">{site.brand.mark}</span>
        <h1>{title}</h1>
        {sub && <p className="login-sub">{sub}</p>}
        {children}
        <a className="login-back" href="/">
          ← Back to the store
        </a>
      </div>
    </div>
  );
}

export function AdminForgotPassword() {
  return (
    <Shell
      title="Forgot your admin password?"
      sub="Enter the email you sign in with. We will send a link to choose a new password."
    >
      <ForgotPasswordForm loginTo="/admin/login" />
    </Shell>
  );
}

export function AdminResetPassword() {
  return (
    <Shell title="Choose a new password">
      <ResetPasswordForm loginTo="/admin/login" forgotTo="/admin/forgot-password" />
    </Shell>
  );
}
