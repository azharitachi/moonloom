import { Navigate } from 'react-router-dom';
import StockWorkspace from '../components/stock/StockWorkspace.jsx';
import { Spinner } from '../../shared/components/ui/Feedback.jsx';
import { useAuth } from '../../shared/context/AuthContext.jsx';
import { staffRedirect } from '../../shared/lib/roleHome.js';

// What warehouse staff see: their warehouse's stock, deliveries, and the requests from branches. Nothing else.
// It uses the same frame as the owner's admin (sidebar, top bar, page heading), with only the warehouse's own sections.
export default function WarehouseApp() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  const away = staffRedirect(user, 'warehouse', '/warehouse');
  if (away) return <Navigate to={away} replace />;
  return <StockWorkspace shell={{ kind: 'Warehouse' }} />;
}
