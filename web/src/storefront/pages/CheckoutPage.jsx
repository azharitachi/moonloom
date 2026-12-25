import { useEffect } from 'react';
import { useCartDrawer } from '../context/CartDrawerContext.jsx';
import AddressFields from '../components/checkout/AddressFields.jsx';
import AccountChoice from '../components/checkout/AccountChoice.jsx';
import ContactFields from '../components/checkout/ContactFields.jsx';
import OrderSummary from '../components/checkout/OrderSummary.jsx';
import SavedAddresses from '../components/checkout/SavedAddresses.jsx';
import PaymentOptions from '../components/checkout/PaymentOptions.jsx';
import FulfilmentChoice from '../components/checkout/FulfilmentChoice.jsx';
import LoyaltyUse, { useLoyaltyBalance } from '../components/checkout/LoyaltyUse.jsx';
import SlotPicker from '../components/checkout/SlotPicker.jsx';
import RxSection from '../components/checkout/RxSection.jsx';
import Turnstile from '../components/checkout/Turnstile.jsx';
import { useCheckoutForm } from '../components/checkout/useCheckoutForm.js';
import Callout from '../../shared/components/ui/Callout.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { EmptyState, ErrorMessage } from '../../shared/components/ui/Feedback.jsx';
import { useCartView } from '../hooks/useCartView.js';
import { useSettings } from '../../shared/hooks/useSettings.js';
import { usable } from '../lib/loyalty.js';
import { formatPrice } from '../../shared/lib/format.js';

export default function CheckoutPage() {
  const { items, total, shipping, taxAdded, taxFor, blocked } = useCartView();
  const { openCart } = useCartDrawer();
  const {
    form,
    set,
    submit,
    submitting,
    error,
    user,
    setCaptcha,
    captchaKey,
    addresses,
    addressId,
    pickAddress,
    points,
    setPoints,
    branchMode,
    pickup,
    setBranchList,
    setRxState,
    slotsOn,
    slot,
    setSlot,
    setSlotRequired,
  } = useCheckoutForm();
  const { loyalty: rules, waUpdates, restaurant, kitchenOpen, prepMinutes } = useSettings();
  const closed = restaurant && kitchenOpen === false; // a restaurant whose kitchen is closed takes no orders
  const balance = useLoyaltyBalance(user, rules);
  const goods = total - (shipping || 0) - taxAdded;
  const off = user && rules ? usable(rules, balance || 0, goods, points) : { discount: 0 };
  // points take money off the goods, so tax added on top shrinks with them
  const payable = total - off.discount + (taxFor(off.discount).added - taxAdded);
  useEffect(() => {
    if (blocked) openCart(); // show the cart, where the problem items are marked
  }, [blocked, openCart]);
  const saved = user && addresses?.length > 0; // has saved addresses to choose from
  const loading = user && addresses === null;

  if (blocked)
    return (
      <EmptyState
        icon="bag"
        title="Some items in your cart need attention"
        text="Something sold out or is no longer available. Fix the items marked in the cart panel, then continue."
      />
    );
  if (!items.length)
    return <EmptyState icon="bag" title="Nothing to check out" to="/shop" action="Back to shop" />;

  return (
    <form onSubmit={submit} className="checkout stack" style={{ gap: 14 }}>
      <h1>Checkout</h1>
      <ErrorMessage message={error} />
      {user && (
        <p className="success-box">
          Ordering as {user.name} ({user.email})
        </p>
      )}
      <OrderSummary />
      <LoyaltyUse
        rules={rules}
        user={user}
        balance={balance}
        base={goods}
        typed={points}
        onTyped={setPoints}
        creating={form.createAccount}
      />
      {branchMode && <FulfilmentChoice onBranches={setBranchList} />}
      {pickup ? (
        <ContactFields form={form} set={set} hideEmail={!!user} />
      ) : loading ? (
        <p className="muted">Loading your addresses…</p>
      ) : saved ? (
        <SavedAddresses
          addresses={addresses}
          selected={addressId}
          onPick={pickAddress}
          form={form}
          set={set}
        />
      ) : null}
      {!pickup && !loading && (!saved || addressId === 'new') && (
        <>
          <ContactFields form={form} set={set} hideEmail={!!user} />
          <AddressFields form={form} set={set} />
          {user && (
            <label className="check card">
              <input
                type="checkbox"
                checked={form.saveAddress}
                onChange={(event) => set({ saveAddress: event.target.checked })}
              />{' '}
              Save this address to my account
            </label>
          )}
        </>
      )}
      {slotsOn && (
        <SlotPicker value={slot} onChange={setSlot} onRules={setSlotRequired} pickup={pickup} />
      )}
      {!user && <AccountChoice form={form} set={set} />}
      <RxSection items={items} onState={setRxState} />
      {waUpdates && (
        <label className="check card wa-optin" data-testid="whatsapp-optin">
          <input
            type="checkbox"
            checked={!!form.whatsappUpdates}
            onChange={(event) => set({ whatsappUpdates: event.target.checked })}
          />{' '}
          <span>
            <strong>Send me order updates on WhatsApp</strong>
            <small className="muted">
              We message the phone number you gave when your order is confirmed, shipped and
              delivered.
            </small>
          </span>
        </label>
      )}
      <PaymentOptions value={form.paymentMethod} onChange={set} pickup={pickup} total={payable} />
      <Turnstile onToken={setCaptcha} resetKey={captchaKey} />
      {restaurant && !closed && (
        <p className="muted" data-testid="prep-time">
          Ready in about {prepMinutes} minutes after you order.
        </p>
      )}
      {closed && (
        <div data-testid="kitchen-closed">
          <Callout tone="warn" title="The kitchen is closed">
            We are not taking orders right now. Please come back a little later.
          </Callout>
        </div>
      )}
      <div className="actionbar">
        <div>
          <span className="muted">Total</span>
          <strong>{formatPrice(payable)}</strong>
        </div>
        <Button loading={submitting} disabled={closed} className="grow">
          Place order
        </Button>
      </div>
    </form>
  );
}
