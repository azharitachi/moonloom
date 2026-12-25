import {
  ForgotPasswordForm,
  ResetPasswordForm,
} from '../../shared/components/account/PasswordForms.jsx';

export function ForgotPasswordPage() {
  return (
    <div className="narrow stack" style={{ gap: 16 }}>
      <h1>Forgot your password?</h1>
      <p className="muted">Enter your email and we will send you a link to choose a new one.</p>
      <ForgotPasswordForm loginTo="/login" />
    </div>
  );
}

export function ResetPasswordPage() {
  return (
    <div className="narrow stack" style={{ gap: 16 }}>
      <h1>Choose a new password</h1>
      <ResetPasswordForm loginTo="/login" forgotTo="/forgot-password" />
    </div>
  );
}
