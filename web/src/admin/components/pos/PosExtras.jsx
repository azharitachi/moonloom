// Extras for the sale: manual discount, coupon, customer and loyalty points.
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';

export default function PosExtras({
  coupon,
  customer,
  extras,
  focusSearch,
  lp,
  points,
  quote,
  setCoupon,
  setCustomer,
  setExtras,
  setPoints,
}) {
  return (
    <Sheet
      open={extras}
      onClose={() => {
        setExtras(false);
        focusSearch();
      }}
      variant="drawer"
      title="Customer and coupon"
      footer={
        <Button
          onClick={() => {
            setExtras(false);
            focusSearch();
          }}
        >
          Done
        </Button>
      }
    >
      <div className="form-grid">
        <Field
          label="Coupon code"
          optional
          value={coupon}
          onChange={(event) => setCoupon(event.target.value)}
          maxLength={30}
          data-testid="coupon"
        />
        <Field
          label="Customer name"
          optional
          value={customer.name}
          onChange={(event) => setCustomer({ ...customer, name: event.target.value })}
          maxLength={100}
        />
        <Field
          label="Customer phone"
          optional
          phone
          value={customer.phone}
          onChange={(event) => setCustomer({ ...customer, phone: event.target.value })}
          maxLength={20}
          data-testid="customer-phone"
        />
        {lp && (
          <div className="stack" style={{ gap: 8 }} data-testid="till-loyalty">
            <b>Loyalty points</b>
            {lp.member ? (
              <p style={{ margin: 0 }}>
                {lp.member.name} has <b data-testid="till-points">{lp.member.balance}</b> points.
              </p>
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                New customer. They are registered with this phone number when the sale is paid.
              </p>
            )}
            {lp.member && lp.member.balance >= lp.rules.min_redeem && (
              <div className="row" style={{ gap: 8, alignItems: 'end' }}>
                <Field
                  label="Points to use"
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={points}
                  onChange={(event) => setPoints(event.target.value)}
                  data-testid="till-points-use"
                />
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!(quote?.loyalty?.max_usable > 0)}
                  onClick={() => setPoints(String(quote.loyalty.max_usable))}
                  data-testid="till-points-max"
                >
                  {quote?.loyalty?.max_usable > 0
                    ? `Use ${quote.loyalty.max_usable}`
                    : 'Add items first'}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}
