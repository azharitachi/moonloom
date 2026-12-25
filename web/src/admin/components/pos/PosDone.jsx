// After a sale: the receipt, with print and new-sale buttons.
import { ReceiptView } from './PosSales.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { formatPrice } from '../../../shared/lib/format.js';

export default function PosDone({ done, focusSearch, paper, setDone, setPaper }) {
  return (
    <Sheet
      open={!!done}
      onClose={() => {
        setDone(null);
        focusSearch();
      }}
      variant="drawer"
      title={done ? `Sale ${done.order_number}` : ''}
      footer={
        <Button
          onClick={() => {
            setDone(null);
            focusSearch();
          }}
          data-testid="new-sale"
        >
          New sale
        </Button>
      }
    >
      {done && (
        <>
          <div className="done-hero">
            <div className="tick">
              <Icon name="check" />
            </div>
            <strong>Sale complete</strong>
            <div className="chg">
              {done.change_due > 0 ? (
                <>
                  Give change: <b>{formatPrice(done.change_due)}</b>
                </>
              ) : (
                'No change to give'
              )}
            </div>
          </div>
          <ReceiptView receipt={done} paper={paper} setPaper={setPaper} />
        </>
      )}
    </Sheet>
  );
}
