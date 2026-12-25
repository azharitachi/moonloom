// The discount panel: quick percentages up to what this cashier may give, an exact percent or amount, and what the shop does not allow.
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { formatPrice } from '../../../shared/lib/format.js';

const QUICK = [5, 10, 15, 20, 25];

export default function PosDiscount({
  discount,
  focusSearch,
  me,
  onClose,
  open,
  quote,
  setDiscount,
}) {
  const room = quote?.ok ? quote.discount_room : null;
  const cashierPct = me.cashier.maxDiscountPct;
  const shopPct = me.settings?.max_discount_pct ?? 100;
  const own = Math.min(cashierPct, shopPct);
  const close = () => {
    onClose();
    focusSearch();
  };
  const active = Number(discount.value) > 0;
  const quick = QUICK.filter((value) => value <= Math.max(own, 0)).concat(
    own > 0 && !QUICK.includes(own) ? [own] : [],
  );
  const exact = (value) => discount.type === 'percent' && String(discount.value) === String(value);
  const needsManager = quote && !quote.ok && quote.details?.code === 'needs_manager';
  return (
    <Sheet
      open={open}
      onClose={close}
      variant="drawer"
      title="Discount"
      footer={
        <div className="row" style={{ gap: 8 }}>
          <Button onClick={close} data-testid="discount-done">
            Done
          </Button>
          {active && (
            <Button
              variant="ghost"
              onClick={() => setDiscount({ type: 'percent', value: '' })}
              data-testid="discount-clear"
            >
              Remove discount
            </Button>
          )}
        </div>
      }
    >
      <div className="pos-disc" data-testid="pos-discount">
        <div className="pos-disc-limits">
          <div>
            <b>{own > 0 ? `${own}%` : 'Manager only'}</b>
            <span>{own > 0 ? 'you can give' : 'you cannot give a discount alone'}</span>
          </div>
          {shopPct < 100 && (
            <div>
              <b>{shopPct}%</b>
              <span>shop maximum</span>
            </div>
          )}
        </div>
        {quick.length > 0 && (
          <div className="pos-disc-quick" role="group" aria-label="Quick discounts">
            {quick.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={exact(value)}
                onClick={() => setDiscount({ type: 'percent', value: String(value) })}
                data-testid={`discount-${value}`}
              >
                {value}%
              </button>
            ))}
          </div>
        )}
        <Segmented
          value={discount.type}
          onChange={(type) => setDiscount({ type, value: '' })}
          options={[
            { value: 'percent', label: 'Percent' },
            { value: 'amount', label: 'Amount' },
          ]}
        />
        <Field
          label={discount.type === 'percent' ? 'Percent off the bill' : 'Amount off the bill'}
          type="number"
          min="0"
          inputMode="numeric"
          value={discount.value}
          onChange={(event) => setDiscount({ ...discount, value: event.target.value })}
          suffix={discount.type === 'percent' ? '%' : undefined}
          prefix={discount.type === 'amount' ? 'Rs.' : undefined}
          data-testid="discount-value"
        />
        {quote?.ok && quote.manual_discount > 0 && (
          <div className="pos-disc-save" data-testid="discount-saving">
            Customer saves <b>{formatPrice(quote.manual_discount)}</b>. New total{' '}
            <b>{formatPrice(quote.total)}</b>.
          </div>
        )}
        {needsManager && (
          <div className="pos-alert">
            <span>{quote.error}</span>
          </div>
        )}
        {room && room.amount > 0 && room.reason && (
          <p className="muted" style={{ margin: 0 }} data-testid="discount-room">
            Up to {formatPrice(room.amount)} can come off this bill. {room.reason}
          </p>
        )}
        {room && room.amount <= 0 && (
          <div className="pos-alert" data-testid="discount-blocked">
            <span>{room.reason}</span>
          </div>
        )}
        {quote?.ok &&
          quote.lines.some((line) => line.max_discount_pct < 100) &&
          room?.amount > 0 && (
            <ul className="pos-disc-lines">
              {quote.lines
                .filter((line) => line.max_discount_pct < 100)
                .map((line) => (
                  <li key={line.variant_id}>
                    {line.name}:{' '}
                    {line.max_discount_pct === 0
                      ? 'no discount'
                      : `up to ${line.max_discount_pct}%`}
                  </li>
                ))}
            </ul>
          )}
      </div>
    </Sheet>
  );
}
