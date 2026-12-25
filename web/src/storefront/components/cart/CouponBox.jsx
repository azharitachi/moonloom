import { useState } from 'react';
import { useCartView } from '../../hooks/useCartView.js';
import Icon from '../../../shared/components/ui/Icon.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';

// "Have a code?" — applied codes show as a removable pill; problems are explained in plain words.
export default function CouponBox() {
  const currentUseCartView = useCartView();
  const [open, setOpen] = useState(!!currentUseCartView.code);
  const [text, setText] = useState('');
  const result = currentUseCartView.couponResult;
  const accepted = currentUseCartView.code && result?.ok;
  const apply = (event) => {
    event.preventDefault();
    if (text.trim()) {
      currentUseCartView.setCode(text);
      setText('');
    }
  };

  if (accepted) {
    return (
      <div className="coupon coupon-ok">
        <span>
          <Icon name="tag" /> <strong>{currentUseCartView.code}</strong> applied
        </span>
        <button type="button" className="link-btn" onClick={() => currentUseCartView.setCode('')}>
          Remove
        </button>
      </div>
    );
  }
  return (
    <div className="coupon">
      {!open && !currentUseCartView.code ? (
        <button type="button" className="link-btn" onClick={() => setOpen(true)}>
          <Icon name="tag" /> Have a promo code?
        </button>
      ) : (
        <>
          {currentUseCartView.code && result && !result.ok && (
            <p className="coupon-bad" role="alert">
              <strong>{currentUseCartView.code}</strong>: {result.message}{' '}
              <button
                type="button"
                className="link-btn"
                onClick={() => currentUseCartView.setCode('')}
              >
                Clear
              </button>
            </p>
          )}
          <form className="coupon-form" onSubmit={apply}>
            <input
              value={text}
              maxLength={limits.promoCode.max}
              onChange={(event) => setText(event.target.value)}
              placeholder="Promo code"
              aria-label="Promo code"
              autoCapitalize="characters"
            />
            <button className="btn btn-soft btn-sm" disabled={!text.trim()}>
              Apply
            </button>
          </form>
        </>
      )}
    </div>
  );
}
