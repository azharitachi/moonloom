import { useAuth } from '../../context/AuthContext.jsx';
import { hasSavedToken } from '../../api/client.js';
import Icon from '../ui/Icon.jsx';

const ROLES = {
  admin: 'the store admin',
  staff: 'a team member',
  branch: 'a branch manager',
  warehouse: 'a warehouse manager',
  cashier: 'a cashier',
  pharmacist: 'a pharmacist',
};

// A small bar that stays on screen while someone is signed in as another person, so it is never forgotten.
export default function ImpersonationBar() {
  const { user, impersonating, stopImpersonating } = useAuth();
  if (!user || !impersonating) return null;
  const back = hasSavedToken();
  return (
    <div className="imp-bar" role="status" data-testid="imp-bar">
      <Icon name="eye" />
      <span className="imp-text">
        Signed in as <b>{user.name || user.email}</b>, {ROLES[user.role] || user.role}
        <small> · done by {impersonating}</small>
      </span>
      <button type="button" onClick={stopImpersonating} data-testid="imp-return">
        {back ? 'Return to my account' : 'Close'}
      </button>
    </div>
  );
}
