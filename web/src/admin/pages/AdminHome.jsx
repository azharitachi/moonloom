import AdminDashboard from './AdminDashboard.jsx';

// The owner's dashboard. A staff member without the reports permission never gets here: the shell sends them to their first page.
export default function AdminHome() {
  return <AdminDashboard />;
}
