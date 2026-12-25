// The top bar of the till: the cashier, the branch, shift and sign-out buttons.
import Icon from '../../../shared/components/ui/Icon.jsx';
import ModeToggle from '../../../shared/components/ui/ModeToggle.jsx';
import { formatPrice } from '../../../shared/lib/format.js';

export default function PosHeader({ holdCount, logout, me, openHolds, setClosing, setSales, sh }) {
  return (
    <header className="pos-top">
      <div className="pos-who">
        <strong>{me.branch.name}</strong>
        <span>{me.cashier.name}</span>
        <span className="pos-chip">
          <Icon name="cash" style={{ width: 16, height: 16 }} /> Drawer{' '}
          {formatPrice(sh.expected_cash)}
        </span>
      </div>
      <nav className="pos-nav">
        <button className="tb" onClick={() => setSales(true)} data-testid="open-sales">
          <Icon name="list" />
          Sales
        </button>
        <button className="tb" onClick={openHolds} data-testid="open-holds">
          <Icon name="clock" />
          Held{holdCount > 0 && <span className="n">{holdCount}</span>}
        </button>
        <button className="tb" onClick={() => setClosing(true)} data-testid="open-close-shift">
          <Icon name="lock" />
          <span className="lbl">Close shift</span>
        </button>
        <ModeToggle className="tb" />
        <button className="tb" onClick={logout}>
          <Icon name="logout" />
          <span className="lbl">Log out</span>
        </button>
      </nav>
    </header>
  );
}
