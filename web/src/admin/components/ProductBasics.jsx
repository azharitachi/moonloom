import Field from '../../shared/components/ui/Field.jsx';
import { useSettings } from '../../shared/hooks/useSettings.js';
import Select from '../../shared/components/ui/Select.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import Lock from './Lock.jsx';
import QuickCategory from './QuickCategory.jsx';
import FormSection from '../../shared/components/ui/FormSection.jsx';
import Counter from '../../shared/components/ui/Counter.jsx';
import { formatPrice } from '../../shared/lib/format.js';
import { LIMITS as limits } from '../../shared/lib/limits.js';

// Live margin under the purchase price: green when it makes money, red when it loses money.
function ProfitNote({ price, cost, tax = 0 }) {
  const item = cost === '' || cost == null ? null : Number(cost);
  if (item == null || !price)
    return (
      <div className="profit-note muted">Add a purchase price to see your profit on each sale.</div>
    );
  const gain = price - item - tax; // tax inside the price goes to the tax authority, not to you
  const pct = Math.round((gain / price) * 100);
  return (
    <div className={`profit-note ${gain >= 0 ? 'good' : 'bad'}`}>
      <span>{gain >= 0 ? 'You earn' : 'You lose'}</span>
      <strong>{formatPrice(Math.abs(gain))}</strong>
      <span>
        per item · {pct}% margin{gain < 0 ? ' (selling below cost)' : ''}
        {tax > 0 ? ` · after ${formatPrice(tax)} tax` : ''}
      </span>
    </div>
  );
}

// lock: { details, prices } = parts the signed-in staff member may not change
// What is needed to save a product: its name, where it belongs, and what it costs the customer.
export default function ProductBasics({ form, set, categories, onCategoryCreated, lock = {} }) {
  return (
    <FormSection
      title="Basics"
      description="What is needed to create the product. A clear name and a fair price do most of the selling."
    >
      <Lock locked={lock.details}>
        <Field
          label="Product name"
          icon="tag"
          maxLength={limits.productName}
          required
          value={form.name}
          onChange={(event) => set({ name: event.target.value })}
          hint="Shown on the product card, the product page and in search."
          example="Satin Pyjama Set"
        />
      </Lock>
      <Lock locked={lock.details}>
        <Field
          label="Category"
          icon="grid"
          hint="Decides where the product shows up when shoppers browse."
        >
          <Select
            label="Category"
            placeholder="Choose a category"
            value={form.category_id}
            onChange={(value) => set({ category_id: value })}
            options={categories.map((category) => ({ value: category.id, label: category.name }))}
          />
          <QuickCategory
            count={categories.length}
            onCreated={(category) => {
              onCategoryCreated(category);
              set({ category_id: category.id });
            }}
          />
        </Field>
      </Lock>
      <Lock locked={lock.prices}>
        {form.upcoming && form.price_tba ? (
          <p className="muted">
            Price to be announced: no selling price is needed yet. Turn this off under “Coming soon”
            when you set one.
          </p>
        ) : (
          <>
            <div className="asec-row">
              <span>
                <b>Ask customers to contact you for the price</b>
                <small>
                  No price is shown. Shoppers can still see the product and message, call or
                  WhatsApp you about it. It cannot be added to the cart.
                </small>
              </span>
              <Switch
                label="Contact for price"
                checked={!!form.price_on_request}
                onChange={(value) => set({ price_on_request: value })}
              />
            </div>
            {form.price_on_request ? (
              <p className="muted">
                Customers see “Contact for price” instead of a price. Turn this off to set a selling
                price.
              </p>
            ) : (
              <Field
                label="Selling price"
                max={limits.price}
                prefix="Rs."
                type="number"
                inputMode="numeric"
                min="1"
                required
                value={form.price}
                onChange={(event) => set({ price: event.target.value })}
                hint="What the customer pays for one item."
                example="2499"
              />
            )}
          </>
        )}
      </Lock>
    </FormSection>
  );
}

// Folded cards: nothing here is needed to save the product.
export function PricingDetails({ form, set, lock = {} }) {
  const taxCfg = useSettings().tax;
  const price = Number(form.price) || 0;
  const rate = form.tax_rate === '' || form.tax_rate == null ? taxCfg?.rate : Number(form.tax_rate);
  const taxInside = taxCfg?.includes && rate > 0 ? Math.round((price * rate) / (100 + rate)) : 0;
  const was = Number(form.compare_at_price) || 0;
  const off = was > price && price > 0 ? Math.round((1 - price / was) * 100) : 0;
  const parts = [
    !form.price_on_request && was ? `Was ${formatPrice(was)}` : '',
    form.cost_price !== '' && form.cost_price != null ? 'Purchase price set' : '',
    taxCfg && form.tax_rate !== '' && form.tax_rate != null ? `Tax ${form.tax_rate}%` : '',
  ].filter(Boolean);
  return (
    <FormSection
      optional
      title="Pricing details"
      summary={parts.length ? parts.join(' · ') : 'Price before discount, purchase price, tax'}
      description="Show a discount, see your profit, and set a tax rate for this product."
    >
      <Lock locked={lock.prices}>
        {!form.price_on_request && (
          <Field
            label="Price before discount"
            max={limits.price}
            prefix="Rs."
            optional
            type="number"
            inputMode="numeric"
            min="0"
            value={form.compare_at_price || ''}
            onChange={(event) => set({ compare_at_price: event.target.value })}
            hint={
              off
                ? `Shoppers will see a strike-through price and a ${off}% off badge.`
                : 'Higher than the selling price. Shows a strike-through and a “% off” badge.'
            }
            example="3499"
          />
        )}
        <div className="row-2">
          <Field
            label="Purchase price"
            max={limits.price}
            prefix="Rs."
            optional
            type="number"
            inputMode="numeric"
            min="0"
            value={form.cost_price ?? ''}
            onChange={(event) => set({ cost_price: event.target.value })}
            hint="What one item costs you (buying or making it). Only you see this. Used to work out your profit."
            example="1500"
          />
          {!form.price_on_request && (
            <ProfitNote price={price} cost={form.cost_price} tax={taxInside} />
          )}
        </div>
      </Lock>
      {taxCfg && (
        <Lock locked={lock.details}>
          <Field
            label="Tax rate (%)"
            optional
            type="number"
            inputMode="decimal"
            min="0"
            max="50"
            step="0.01"
            value={form.tax_rate ?? ''}
            onChange={(event) => set({ tax_rate: event.target.value })}
            hint={`Leave empty to use the store rate (${taxCfg.rate}%). Enter 0 for a tax-exempt product.`}
            example={String(taxCfg.rate)}
            data-testid="product-tax-rate"
          />
        </Lock>
      )}
    </FormSection>
  );
}

export function DescriptionCard({ form, set, lock = {} }) {
  const text = (form.description || '').trim();
  return (
    <FormSection
      optional
      title="Description"
      summary={text ? `${text.length} characters` : 'Not written yet'}
      description="What a customer would ask before buying."
    >
      <Lock locked={lock.details}>
        <Field
          label="Description"
          optional
          hint="Fabric, fit, care, anything a customer would ask before buying."
        >
          <textarea
            rows="5"
            maxLength={limits.productDescription}
            value={form.description || ''}
            onChange={(event) => set({ description: event.target.value })}
            placeholder="Soft satin set with a relaxed fit. Machine wash cold."
          />
          <Counter value={form.description} max={limits.productDescription} />
        </Field>
      </Lock>
    </FormSection>
  );
}
