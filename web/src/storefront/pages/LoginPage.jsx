import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { afterLogin } from '../../shared/lib/roleHome.js';
import LoginForm from '../../shared/components/account/LoginForm.jsx';

export default function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  return (
    <div className="narrow stack" style={{ gap: 16 }}>
      <h1>Welcome back</h1>
      <LoginForm onSuccess={(user) => navigate(afterLogin(user, next), { replace: true })} />
      <p className="muted center">
        New here?{' '}
        <Link className="link" to="/signup">
          Create an account
        </Link>
      </p>
    </div>
  );
}
