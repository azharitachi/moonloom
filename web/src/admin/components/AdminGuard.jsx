import { Navigate } from 'react-router-dom';
import { useAuth } from '../../shared/context/AuthContext.jsx';
import { homeFor } from '../../shared/lib/roleHome.js';
import { Spinner } from '../../shared/components/ui/Feedback.jsx';

export default function AdminGuard({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/admin/login" replace />;
  if (!['admin', 'staff'].includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return children;
}
