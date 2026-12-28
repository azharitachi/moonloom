import { useEffect, useRef, useState } from 'react';
import { useSite, useSettings } from '../../shared/hooks/useSettings.js';
import Field from '../../shared/components/ui/Field.jsx';
import OptionSelect from './OptionSelect.jsx';
import StockElsewhere from './StockElsewhere.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import { LIMITS as limits } from '../../shared/lib/limits.js';

// One card per variant (works on phones). Size and colour are picked from the values defined under Filters.
// extras: the extra product options of the store, [{ key, label, values }]
export default function VariantEditor({
  variants,
  onChange,
  colorOptions,
  sizeOptions,
  extras = [],
  basePrice,
  costBase,
  askAll = false,
}) {
  const { options } = useSite();
  const { branches, restaurant } = useSettings();
  const hideStock = branches || restaurant; // branches hold their own stock; a restaurant has a menu, not stock
  // One spreadsheet-style row per variant when there is room for every column, cards otherwise.
  const root = useRef(null);
  const [wide, setWide] = useState(false);
  const need = (5 + extras.length + (hideStock ? 0 : 1)) * 150 + 40;
  useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([error]) => setWide(error.contentRect.width >= need));
    ro.observe(el);
    return () => ro.disconnect();
  }, [need]);
  const update = (index, patch) =>
    onChange(
      variants.map((variant, position) =>
        position === index ? { ...variant, ...patch } : variant,
      ),
    );
  return (
    <div
      ref={root}
      className={`stack vgrid${wide ? ' wide' : ''}`}
      style={{
        gap: 10,
        '--vcols': `1.1fr 1.1fr ${extras.map(() => '1fr ').join('')}${hideStock ? '' : '.7fr '}.8fr .9fr 1fr 1.1fr 36px`,
      }}
    >
      {variants.length > 0 && (
        <div className="vhead" aria-hidden="true">
          <span>{options.option2}</span>
          <span>{options.option1}</span>
          {extras.map((extra) => (
            <span key={extra.key}>{extra.label}</span>
          ))}
          {!hideStock && <span>In stock</span>}
          <span>Price</span>
          <span>Purchase price</span>
          <span>SKU</span>
          <span>Barcode</span>
          <span />
        </div>
      )}
      {branches && <StockElsewhere />}
      {variants.length > 0 && (
        <p className="field-hint">
          Leave a variant’s price empty to use the product’s selling price. Set it only when this
          size or colour costs more or less. The same goes for the purchase price. Tick “Contact for
          price” on a variant that shoppers should ask about instead of buying.
        </p>
      )}
      {variants.map((variant, index) => (
        <div className="vcard" key={variant.id || `new-${index}`}>
          <OptionSelect
            label={options.option2}
            icon="palette"
            options={colorOptions}
            maxLength={limits.option2}
            value={variant.color}
            onChange={(color) => update(index, { color })}
            placeholder="e.g. Black"
          />
          <OptionSelect
            label={options.option1}
            icon="box"
            options={sizeOptions}
            maxLength={limits.option1}
            value={variant.size}
            onChange={(size) => update(index, { size })}
            placeholder="e.g. M"
          />
          {extras.map((extra) => (
            <OptionSelect
              key={extra.key}
              optional
              label={extra.label}
              icon="tag"
              options={extra.values}
              maxLength={40}
              value={variant.extra?.[extra.key] || ''}
              onChange={(val) =>
                update(index, { extra: { ...(variant.extra || {}), [extra.key]: val } })
              }
              placeholder="e.g. Cotton"
            />
          ))}
          {!hideStock && (
            <Field
              label="In stock"
              icon="hash"
              type="number"
              inputMode="numeric"
              min="0"
              max={limits.stock}
              value={variant.stock}
              onChange={(event) => update(index, { stock: Number(event.target.value) })}
            />
          )}
          <div className="vprice">
            <Field
              label="Price"
              optional
              icon="cash"
              type="number"
              inputMode="numeric"
              min="1"
              max={limits.price}
              disabled={askAll || !!variant.price_on_request}
              value={askAll || variant.price_on_request ? '' : (variant.price ?? '')}
              placeholder={
                askAll || variant.price_on_request ? 'Contact' : basePrice ? `${basePrice}` : 'Same'
              }
              onChange={(event) =>
                update(index, {
                  price: event.target.value === '' ? null : Number(event.target.value),
                })
              }
            />
            {!askAll && (
              <label className="vask">
                <input
                  type="checkbox"
                  checked={!!variant.price_on_request}
                  onChange={(event) =>
                    update(index, {
                      price_on_request: event.target.checked,
                      ...(event.target.checked ? { price: null } : {}),
                    })
                  }
                  data-testid="variant-ask"
                />
                <span>Contact for price</span>
              </label>
            )}
          </div>
          <Field
            label="Purchase price"
            optional
            icon="cash"
            type="number"
            inputMode="numeric"
            min="0"
            max={limits.price}
            value={variant.cost_price ?? ''}
            placeholder={costBase !== '' && costBase != null ? `${costBase}` : 'Same'}
            onChange={(event) =>
              update(index, {
                cost_price: event.target.value === '' ? null : Number(event.target.value),
              })
            }
          />
          <Field
            label="SKU"
            optional
            icon="hash"
            maxLength={limits.sku}
            value={variant.sku || ''}
            placeholder="Your own code"
            onChange={(event) => update(index, { sku: event.target.value })}
          />
          <Field
            label="Barcode"
            optional
            icon="hash"
            maxLength={48}
            value={variant.barcode || ''}
            placeholder="Scan or type"
            hint="Used at the till. Each code can belong to one item only."
            onChange={(event) => update(index, { barcode: event.target.value })}
            data-testid="variant-barcode"
          />
          <button
            type="button"
            className="icon-btn vcard-x"
            onClick={() => onChange(variants.filter((_, position) => position !== index))}
            aria-label="Remove variant"
            title="Remove variant"
          >
            <Icon name="trash" />
          </button>
        </div>
      ))}
      {!variants.length && (
        <p className="muted">No variants yet. Use “Create variants” above, or add one by hand.</p>
      )}
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        data-add-variant
        onClick={() =>
          onChange([
            ...variants,
            {
              id: null,
              size: '',
              color: '',
              extra: {},
              sku: '',
              stock: 10,
              price: null,
              price_on_request: false,
              cost_price: null,
            },
          ])
        }
      >
        <Icon name="plus" /> Add a variant by hand
      </button>
    </div>
  );
}
