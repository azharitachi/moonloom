import { Link, useNavigate } from 'react-router-dom';
import SignupForm from '../components/account/SignupForm.jsx';

export default function SignupPage() {
  const navigate = useNavigate();
  return (
    <div className="narrow stack" style={{ gap: 16 }}>
      <h1>Create account</h1>
      <SignupForm onSuccess={() => navigate('/shopper')} />
      <p className="muted center">
        Already registered?{' '}
        <Link className="link" to="/login">
          Log in
        </Link>
      </p>
    </div>
  );
}
