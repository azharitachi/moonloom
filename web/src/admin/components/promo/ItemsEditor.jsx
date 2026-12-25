import { useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import Icon from '../../../shared/components/ui/Icon.jsx';
import { variantText } from '../../../shared/lib/options.js';
import Select from '../../../shared/components/ui/Select.jsx';
import ProductPicker from './ProductPicker.jsx';

const label = (value) => variantText(value) || 'Standard';

// The products a promotion covers. kind: product | variant | bundle.
// Each item: {product_id, variant_id, qty, product_name, image, variant_label}
export default function ItemsEditor({ kind, items, onChange }) {
  const [variants, setVariants] = useState({}); // product_id -> [{id,size,color}]
  const need = kind !== 'product';

  const loadVariants = async (pid) => {
    if (variants[pid]) return;
    const { product } = await adminApi.products.get(pid);
    setVariants((previousVariants) => ({ ...previousVariants, [pid]: product.variants || [] }));
  };
  const add = (product) => {
    if (kind !== 'bundle' && items.some((item) => item.product_id === product.id)) return;
    onChange([
      ...items,
      {
        product_id: product.id,
        variant_id: '',
        qty: 1,
        product_name: product.name,
        image: product.image,
      },
    ]);
    if (need) loadVariants(product.id);
  };
  const set = (number, patch) =>
    onChange(items.map((it, index) => (index === number ? { ...it, ...patch } : it)));
  const drop = (number) => onChange(items.filter((_, index) => index !== number));

  return (
    <div className="stack" style={{ gap: 10 }}>
      <ProductPicker
        onPick={add}
        placeholder={
          kind === 'bundle' ? 'Search a product to put in the bundle…' : 'Search products on offer…'
        }
      />
      {items.length === 0 && (
        <p className="muted">
          {kind === 'bundle'
            ? 'Add at least two items (or two of the same item).'
            : 'No products chosen yet.'}
        </p>
      )}
      <ul className="ie-list">
        {items.map((it, index) => (
          <li key={`${it.product_id}-${index}`} onFocus={() => need && loadVariants(it.product_id)}>
            {it.image ? <img src={it.image} alt="" /> : <span className="pp-ph" />}
            <div className="ie-main">
              <strong>{it.product_name}</strong>
              {need && (
                <div onClick={() => loadVariants(it.product_id)}>
                  <Select
                    label={`Variant of ${it.product_name}`}
                    value={it.variant_id || ''}
                    onChange={(value) => set(index, { variant_id: value })}
                    placeholder={
                      kind === 'variant' ? 'Choose the variant…' : 'Any variant (customer chooses)'
                    }
                    options={[
                      ...(kind === 'variant'
                        ? []
                        : [{ value: '', label: 'Any variant (customer chooses)' }]),
                      ...(it.variant_id && !variants[it.product_id]
                        ? [{ value: it.variant_id, label: it.variant_label || 'Selected variant' }]
                        : []),
                      ...(variants[it.product_id] || []).map((item) => ({
                        value: item.id,
                        label: label(item),
                      })),
                    ]}
                  />
                </div>
              )}
            </div>
            {kind === 'bundle' && (
              <label className="ie-qty">
                Qty{' '}
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={it.qty}
                  onChange={(event) =>
                    set(index, { qty: Math.max(1, Number(event.target.value) || 1) })
                  }
                />
              </label>
            )}
            <button
              type="button"
              className="icon-btn"
              onClick={() => drop(index)}
              aria-label={`Remove ${it.product_name}`}
            >
              <Icon name="close" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
