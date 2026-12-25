import { useState } from 'react';
import { useCart } from '../../context/CartContext.jsx';
import { formatPrice, timeLeft } from '../../../shared/lib/format.js';
import { useNow } from '../../hooks/useNow.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import { useCartDrawer } from '../../context/CartDrawerContext.jsx';
import { variantText } from '../../../shared/lib/options.js';

// One bundle: pick a variant for each member (pre-picked when there is only one), add them all at once.
export function BundleCard({ bundle, product }) {
  const cart = useCart();
  const { openCart } = useCartDrawer();
  const now = useNow();
  const [pick, setPick] = useState(() =>
    Object.fromEntries(
      bundle.items.map((it, index) => [index, it.variants.length === 1 ? it.variants[0].id : '']),
    ),
  );
  const [err, setErr] = useState(false);
  const left = timeLeft(bundle.ends_at, now);

  const add = () => {
    if (bundle.items.some((_, index) => !pick[index])) {
      setErr(true);
      return;
    }
    bundle.items.forEach((it, index) => {
      const value = it.variants.find((variant) => variant.id === pick[index]);
      cart.add({
        variantId: value.id,
        productId: it.product_id,
        slug: it.slug,
        name: it.name,
        image: it.image,
        size: value.size,
        color: value.color,
        extra: value.extra || {},
        price: value.price,
        qty: it.qty,
        stock: value.stock,
      });
    });
    openCart();
  };

  return (
    <article className="bundle">
      <header>
        <strong>{bundle.name}</strong>
        {bundle.badge && <span className="tag-inline">{bundle.badge}</span>}
      </header>
      {bundle.description && <p className="muted">{bundle.description}</p>}
      <ul className="bundle-items">
        {bundle.items.map((it, index) => (
          <li key={index} className={it.product_id === product?.id ? 'here' : ''}>
            {it.image && <img src={it.image} alt="" />}
            <div>
              <span>
                {it.qty > 1 ? `${it.qty} × ` : ''}
                {it.name}
              </span>
              {it.variants.length > 1 ? (
                <div className={`bundle-pick ${err && !pick[index] ? 'bad' : ''}`}>
                  <Select
                    compact
                    label={`Option for ${it.name}`}
                    placeholder="Choose option"
                    value={pick[index]}
                    onChange={(value) => {
                      setPick({ ...pick, [index]: value });
                      setErr(false);
                    }}
                    options={it.variants.map((variant) => ({
                      value: String(variant.id),
                      label: variantText(variant) || 'Standard',
                    }))}
                  />
                </div>
              ) : (
                <small className="muted">{variantText(it.variants[0])}</small>
              )}
            </div>
          </li>
        ))}
      </ul>
      <footer>
        <div>
          <strong>{formatPrice(bundle.bundle_price)}</strong>{' '}
          <s className="price-old">{formatPrice(bundle.regular_price)}</s>
          <small className="save-note">
            Save {formatPrice(bundle.save)}
            {left ? ` · ends in ${left}` : ''}
          </small>
        </div>
        <Button onClick={add}>Add bundle</Button>
      </footer>
    </article>
  );
}

export default function BundleCards({ bundles, product }) {
  if (!bundles?.length) return null;
  return (
    <section className="bundles">
      <h3>Bundle &amp; save</h3>
      {bundles.map((bundle) => (
        <BundleCard key={bundle.id} bundle={bundle} product={product} />
      ))}
    </section>
  );
}
