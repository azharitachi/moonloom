// The list of held carts, to resume or drop.
import { posApi } from '../../api/posApi.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';

export default function PosHolds({ holds, openHolds, resume, setHolds, toast }) {
  return (
    <Sheet open={!!holds} onClose={() => setHolds(null)} variant="drawer" title="Held carts">
      {holds && !holds.length && <p className="muted">No held carts.</p>}
      {holds?.map((hold) => (
        <div key={hold.id} className="pos-line" data-testid="hold-row">
          <span>
            <strong>{hold.label || 'Cart'}</strong>
            <br />
            <small>{hold.count} items</small>
          </span>
          <Button size="sm" onClick={() => resume(hold.id)} data-testid="resume-hold">
            Resume
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              try {
                await posApi.dropHold(hold.id);
                openHolds();
              } catch (error) {
                toast(error.message);
                openHolds();
              }
            }}
          >
            Delete
          </Button>
        </div>
      ))}
    </Sheet>
  );
}
