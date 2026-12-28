import { useEffect, useRef, useState } from 'react';
import { useCart } from '../../context/CartContext.jsx';
import { useSettings, useSite } from '../../../shared/hooks/useSettings.js';
import { dimsOf, valueOf } from '../../../shared/lib/options.js';
import { discountPercent, formatPrice } from '../../../shared/lib/format.js';
import { comingLabel } from '../../../shared/lib/launch.js';
import NotifyForm from './NotifyForm.jsx';
import ContactForPrice from './ContactForPrice.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Price from '../../../shared/components/ui/Price.jsx';
import QuantityInput from '../../../shared/components/ui/QuantityInput.jsx';
import { useCartDrawer } from '../../context/CartDrawerContext.jsx';
import BundleCards from './BundleCards.jsx';
import DealBanner from './DealBanner.jsx';
import HeartButton from './HeartButton.jsx';
import ProductDetails from './ProductDetails.jsx';
import Stars from './Stars.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import VariantPicker, { optionsFor } from './VariantPicker.jsx';
import { useBookable } from '../../hooks/useBookable.js';
import { hoursText } from '../../../shared/lib/appointments.js';

// "★★★★☆ 4.5 · 12 reviews": the shopper's first look at what others think. It jumps to the reviews.
function RatingLine({ summary }) {
  const jump = (event) => {
    event.preventDefault();
    document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth' });
  };
  return (
    <a href="#reviews" className="pinfo-rating" onClick={jump} data-testid="rating-line">
      {summary.count ? (
        <>
          <Stars value={summary.average} />
          <b>{summary.average.toFixed(1)}</b>
          <span className="muted">
            {summary.count} review{summary.count === 1 ? '' : 's'}
          </span>
        </>
      ) : (
        <span className="muted">No reviews yet. Be the first to write one.</span>
      )}
    </a>
  );
}

export default function ProductInfo({ product, summary }) {
  const cart = useCart();
  const { openCart } = useCartDrawer();
  const settings = useSettings();
  const missingRef = useRef(null);
  const { options } = useSite();
  const dims = dimsOf(options);

  // Every option the product has is chosen in turn: the first one starts on the first thing in stock, and a later option
  // is picked for the shopper when only one choice is left.
  const settle = (sel, from) => {
    const next = { ...sel };
    for (let index = from; index < dims.length; index++) {
      const choices = optionsFor(product.variants, dims, next, index);
      const stillOk =
        next[dims[index].key] &&
        choices.some((choice) => choice.ok && choice.value === next[dims[index].key]);
      if (stillOk) continue;
      const open = choices.filter((choice) => choice.ok);
      next[dims[index].key] =
        index === 0
          ? open[0]?.value || choices[0]?.value || ''
          : open.length === 1
            ? open[0].value
            : '';
    }
    return next;
  };
  const [sel, setSel] = useState(() => settle({}, 0));
  const [qty, setQty] = useState(1);
  const bookable = useBookable();
  const service = bookable.services.find((item) => item.id === product.id);
  const [showError, setShowError] = useState(false);
  // Once the buy bar has scrolled out of sight (desktop), a slim bar at the top keeps the price and "Add to cart" in reach.
  const buyRef = useRef(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const node = buyRef.current;
    if (!node || !('IntersectionObserver' in window)) return undefined;
    const watcher = new IntersectionObserver(([entry]) =>
      setStuck(!entry.isIntersecting && entry.boundingClientRect.top < 0),
    );
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [product.upcoming]);

  const variant = product.variants.find((currentVariant) =>
    dims.every((dim) => (valueOf(currentVariant, dim) || '') === (sel[dim.key] || '')),
  );
  const soldOut = !product.variants.some((currentVariant) => currentVariant.stock > 0);
  const menu = !!settings.restaurant; // a restaurant: dishes are available or not, there is no stock to show
  const soldOutText = menu ? 'Not available now' : 'Sold out';
  // a variant can have its own price; blank = the product price
  const sale = (ta) => ta.sale_price ?? ta.price ?? product.price;
  const regular = (currentVariant) =>
    currentVariant.regular_price ?? currentVariant.price ?? product.price;
  const unit = variant ? sale(variant) : product.price;
  // "contact for price": the whole product, or only the chosen variant, has no price (the cart and the total do not apply)
  const asks = !!product.price_on_request || !!variant?.price_on_request;
  const prices = product.variants.filter((item) => !item.price_on_request).map(sale);
  const lowest = prices.length ? Math.min(...prices) : 0;
  const highest = prices.length ? Math.max(...prices) : 0;
  const range = !variant && highest > lowest;
  // some sizes or colours are priced and others are on request: say so next to the "From" price
  const partly =
    !product.price_on_request && product.variants.some((item) => item.price_on_request);
  const compareAt = variant
    ? regular(variant) > unit
      ? regular(variant)
      : variant.price != null
        ? null
        : product.compare_at_price
    : range
      ? null
      : product.compare_at_price;
  const off = discountPercent(unit, compareAt);
  const brand = product.attributes.find((attribute) => attribute.label.toLowerCase() === 'brand')
    ?.values[0];

  const pick = (key, value) => {
    const index = dims.findIndex((dim) => dim.key === key);
    setSel(settle({ ...sel, [key]: value }, index + 1)); // choices after this one are kept while they are still available
    setShowError(false);
  };

  const add = () => {
    if (!variant) {
      setShowError(true);
      missingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    cart.add({
      variantId: variant.id,
      productId: product.id,
      slug: product.slug,
      name: product.name,
      image: product.images[0] || '',
      size: variant.size,
      color: variant.color,
      extra: variant.extra || {},
      price: unit,
      qty,
      stock: variant.stock,
    });
    openCart(); // the cart opens beside the page, so the shopper sees what was added and can keep browsing
  };

  // A service booked at a time: no cart, a "Book" button that starts the booking with this service chosen.
  if (service) {
    return (
      <div className="pinfo" data-testid="service-info">
        <div className="row between" style={{ alignItems: 'start' }}>
          <h1>{product.name}</h1>
        </div>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <span className="pinfo-price">
            <Price price={service.fromPrice} from={service.toPrice > service.fromPrice} />
          </span>
          <span className="tag-inline">{hoursText(service.duration)}</span>
        </div>
        <div className="buybar">
          <div className="buybar-price">
            <span className="muted">Takes</span>
            <strong>{hoursText(service.duration)}</strong>
          </div>
          <Button to={`/book?service=${service.id}`} className="grow" data-testid="book-this">
            Book this service
          </Button>
        </div>
        <ul className="trust">
          <li>
            <Icon name="calendar" /> Pick your day and time. Free changes up to{' '}
            {bookable.cancelHours} hours before
          </li>
        </ul>
        <ProductDetails product={product} freeOver={settings.freeShippingOver} />
      </div>
    );
  }

  // Not on sale yet: show when it comes and what it will cost (if announced), and let shoppers ask to be told. No cart.
  if (product.upcoming) {
    return (
      <div className="pinfo">
        {brand && <p className="muted pinfo-brand">{brand}</p>}
        <div className="row between" style={{ alignItems: 'start' }}>
          <h1>{product.name}</h1>
          <HeartButton productId={product.id} className="heart-page" />
        </div>
        <div className="soon-box">
          <span className="tag-soon-inline">{comingLabel(product)}</span>
          {product.price_tba ? (
            <p className="price-tba">Price to be announced</p>
          ) : (
            <p className="pinfo-price">
              <Price price={product.price} compareAt={product.compare_at_price} />
            </p>
          )}
          <p className="muted">
            {product.launch_at
              ? 'It will be on sale from this date.'
              : 'We have not announced the launch date yet.'}
          </p>
          <NotifyForm slug={product.slug} />
        </div>
        <ProductDetails product={product} freeOver={settings.freeShippingOver} />
      </div>
    );
  }

  return (
    <div className="pinfo">
      {brand && <p className="muted pinfo-brand">{brand}</p>}
      <div className="row between" style={{ alignItems: 'start' }}>
        <h1>{product.name}</h1>
        <HeartButton productId={product.id} className="heart-page" />
      </div>
      <RatingLine summary={summary} />
      {product.rx_required && (
        <p className="success-box" data-testid="rx-badge" style={{ margin: '0 0 8px' }}>
          <b>Prescription required.</b> You upload your doctor’s prescription at checkout and a
          pharmacist approves it before we confirm your order.
        </p>
      )}
      <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        {asks ? (
          <span className="pinfo-price price-ask" data-testid="price-ask">
            Contact for price
          </span>
        ) : (
          <span className="pinfo-price">
            <Price
              price={range || (partly && !variant) ? lowest : unit}
              compareAt={compareAt}
              from={range || (partly && !variant)}
            />
          </span>
        )}
        {partly && !variant && <span className="tag-inline">Some options: contact for price</span>}
        {!asks && off > 0 && (
          <span className="tag-inline" data-testid="save-badge">
            Save {formatPrice(compareAt - unit)} · {off}% off
          </span>
        )}
      </div>

      <DealBanner
        deal={product.deal}
        save={!asks && compareAt > unit ? (compareAt - unit) * qty : 0}
      />

      <VariantPicker
        variants={product.variants}
        swatches={product.swatches || {}}
        dims={dims}
        sel={sel}
        onPick={pick}
        firstMissingRef={missingRef}
        showError={showError}
      />

      {asks && <ContactForPrice product={product} variant={variant} />}

      {!asks && (
        <div className="row between">
          <QuantityInput
            value={qty}
            max={menu ? Math.min(variant?.stock || 10, 20) : variant?.stock || 10}
            onChange={setQty}
          />
          {variant && !menu && (
            <span className={variant.stock <= 3 ? 'low-stock' : 'muted'}>
              {variant.stock <= 5 ? `Only ${variant.stock} left` : 'In stock'}
            </span>
          )}
        </div>
      )}

      {!asks && (
        <div className="buybar" ref={buyRef}>
          <div className="buybar-price">
            <span className="muted">Total</span>
            <strong>{formatPrice(unit * qty)}</strong>
          </div>
          <Button onClick={add} disabled={soldOut} className="grow">
            {soldOut ? soldOutText : menu ? 'Add to order' : 'Add to cart'}
          </Button>
        </div>
      )}

      {soldOut && !menu && !asks && (
        <div className="soon-box">
          <NotifyForm slug={product.slug} restock />
        </div>
      )}

      <ul className="trust" data-testid="trust">
        <li>
          <Icon name="cash" /> Cash on delivery available
        </li>
        {settings.freeShippingOver > 0 && (
          <li>
            <Icon name="truck" /> Free delivery over {formatPrice(settings.freeShippingOver)}
          </li>
        )}
        <li>
          <Icon name="pin" /> Track your order any time with your order number
        </li>
      </ul>

      <BundleCards bundles={product.bundles} product={product} />

      <ProductDetails product={product} freeOver={settings.freeShippingOver} />

      {stuck && !asks && (
        <div className="stickybuy" data-testid="sticky-buy">
          {product.images[0] && <img src={product.images[0]} alt="" />}
          <div className="stickybuy-name">
            <b>{product.name}</b>
            <span className="muted">
              {[
                variant?.size !== 'Standard' && variant?.size,
                variant?.color !== 'Standard' && variant?.color,
              ]
                .filter(Boolean)
                .join(' · ') || 'Choose your options'}
            </span>
          </div>
          <strong>{formatPrice(unit * qty)}</strong>
          <Button onClick={add} disabled={soldOut}>
            {soldOut ? soldOutText : menu ? 'Add to order' : 'Add to cart'}
          </Button>
        </div>
      )}
    </div>
  );
}
