import { useMemo, useState } from 'react';
import Button from '../../shared/components/ui/Button.jsx';
import { ErrorMessage } from '../../shared/components/ui/Feedback.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import AttributePickers from './AttributePickers.jsx';
import ImageEditor from './ImageEditor.jsx';
import VideoField from './VideoField.jsx';
import ProductBasics, { DescriptionCard, PricingDetails } from './ProductBasics.jsx';
import ProductLaunch from './ProductLaunch.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import FormSection, {
  DetailsProvider,
  MoreDetails,
  useDetails,
} from '../../shared/components/ui/FormSection.jsx';
import SaveBar from '../../shared/components/ui/SaveBar.jsx';
import Lock from './Lock.jsx';
import { useAccess } from '../hooks/useAccess.jsx';
import VariantEditor from './VariantEditor.jsx';
import StockElsewhere from './StockElsewhere.jsx';
import VariantGenerator from './VariantGenerator.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { LIMITS as limits } from '../../shared/lib/limits.js';
import { useSettings, useSite } from '../../shared/hooks/useSettings.js';

const EMPTY = {
  name: '',
  category_id: '',
  price: '',
  compare_at_price: '',
  cost_price: '',
  tax_rate: '',
  description: '',
  images: [],
  video_url: '',
  is_active: true,
  is_featured: false,
  rx_required: false,
  has_expiry: false,
  value_ids: [],
  variants: [],
  upcoming: false,
  launch_at: '',
  price_tba: false,
  price_on_request: false,
  teaser: true,
};

const valuesOf = (filters, type, fallback) => {
  const labels =
    filters.find((filter) => filter.type === type)?.values.map((value) => value.label) || [];
  return labels.length ? labels : fallback;
};

const PARTS = [
  ['products.edit_details', 'the details'],
  ['products.edit_prices', 'prices'],
  ['products.edit_variants', 'variants'],
  ['products.edit_stock', 'stock'],
];
const allowed = (can) =>
  PARTS.filter(([key]) => can(key))
    .map(([, label]) => label)
    .join(', ') || 'nothing here';

// Required first (name, category, price, stock), then "more details" folded below it.
export default function ProductForm(props) {
  return (
    <DetailsProvider>
      <ProductFormBody {...props} />
    </DetailsProvider>
  );
}

function ProductFormBody({
  initial,
  defaults,
  categories,
  filters,
  onCategoryCreated,
  onFiltersChanged,
  onSave,
}) {
  const base = initial || { ...EMPTY, ...defaults };
  const start = useMemo(
    () =>
      JSON.stringify({
        ...(initial || EMPTY),
        available: initial
          ? (initial.variants || []).some((variant) => Number(variant.stock) > 0)
          : true,
      }),
    [initial],
  );
  // restaurant: an item is available or not (no stock). An item being edited is available when any size has stock.
  const [form, setForm] = useState(() => ({
    ...base,
    available: initial
      ? (initial.variants || []).some((variant) => Number(variant.stock) > 0)
      : true,
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { reveal } = useDetails();
  // staff may be allowed to change only some parts of a product; the rest is shown but locked (the server checks too)
  const { can, owner } = useAccess();
  const locks = initial
    ? {
        details: !can('products.edit_details'),
        prices: !can('products.edit_prices'),
        variants:
          !can('products.edit_variants') &&
          !can('products.edit_stock') &&
          !can('products.edit_prices'),
      }
    : {};
  const { options } = useSite();
  const taxOn = !!useSettings().tax;
  const { rx: rxOn, stock: stockOn, branches, restaurant } = useSettings();
  const set = (patch) => setForm((previousForm) => ({ ...previousForm, ...patch }));
  const sizeOptions = valuesOf(filters, 'size', ['S', 'M', 'L', 'XL']);
  const colorOptions = valuesOf(filters, 'color', ['Black', 'White']);
  // the extra options the seller added (Material, Style…) with the values already offered for them
  const extras = (options.extra || []).map((item) => ({
    ...item,
    values:
      filters
        .find((filter) => filter.type === 'option' && filter.slug === item.key)
        ?.values.map((value) => value.label) || [],
  }));
  // A product without options is stored as one plain "Standard" variant, so stock, orders and the cart work the same
  const isPlain = (variant) =>
    (variant.size || 'Standard') === 'Standard' &&
    (variant.color || 'Standard') === 'Standard' &&
    !Object.values(variant.extra || {}).some(Boolean);
  const [simple, setSimple] = useState(
    !form.variants.length ? !initial : form.variants.length === 1 && isPlain(form.variants[0]),
  );
  const plain = form.variants[0] || { stock: 0, sku: '', barcode: '' };
  const setPlain = (patch) =>
    set({
      variants: [
        { size: 'Standard', color: 'Standard', price: null, ...form.variants[0], ...patch },
      ],
    });
  const toggleSimple = (on) => {
    setSimple(on);
    if (on) setPlain({});
    else if (form.variants.length === 1 && isPlain(form.variants[0])) set({ variants: [] });
  };
  // "Add sizes or colours" (also Alt+V) leaves the plain-product mode and starts the first option row
  const startOptions = () => {
    setSimple(false);
    set({
      variants: [
        ...form.variants.filter((variant) => variant.id),
        {
          id: null,
          size: '',
          color: '',
          extra: {},
          sku: '',
          stock: 10,
          price: null,
          cost_price: null,
        },
      ],
    });
  };
  const dirty = JSON.stringify(form) !== start;
  const stockTotal = form.variants.reduce(
    (total, variant) => total + (Number(variant.stock) || 0),
    0,
  );

  const submit = async (event, another = false) => {
    event?.preventDefault();
    if (!form.name.trim()) {
      setError('Give the product a name first.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const tba = form.upcoming && form.price_tba;
    const ask = !tba && !!form.price_on_request;
    if (!tba && !ask && !(Number(form.price) > 0)) {
      setError('Enter a selling price greater than 0.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave(
        {
          ...form,
          price: tba || ask ? 0 : Number(form.price),
          price_on_request: ask,
          upcoming: !!form.upcoming,
          price_tba: tba,
          launch_at:
            form.upcoming && form.launch_at ? new Date(form.launch_at).toISOString() : null,
          compare_at_price: Number(form.compare_at_price) || null,
          cost_price:
            form.cost_price === '' || form.cost_price == null ? null : Number(form.cost_price),
          // only stores that charge tax send it, so a hidden field never wipes a saved rate
          tax_rate: !taxOn
            ? undefined
            : form.tax_rate === '' || form.tax_rate == null
              ? null
              : Number(form.tax_rate),
        },
        another,
      );
      if (another) setBusy(false);
    } catch (err) {
      setError(err.message);
      reveal(); // the problem may be in a folded card
      setBusy(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <form className="stack admin-form" style={{ gap: 16 }} onSubmit={submit}>
      <ErrorMessage message={error} />
      {initial && !owner && Object.values(locks).some(Boolean) && (
        <Callout tone="info" title="Some parts are locked for you">
          You can change {allowed(can)}. The rest is shown but greyed out.
        </Callout>
      )}
      <ProductBasics
        form={form}
        set={set}
        categories={categories}
        onCategoryCreated={onCategoryCreated}
        lock={locks}
      />
      <Lock locked={locks.variants}>
        <FormSection
          title={
            restaurant
              ? `${options.option1} & ${options.option2}`
              : `${options.option1} & ${options.option2} · stock`
          }
          description={
            restaurant
              ? 'Each combination customers can pick is a variant, for example a portion size with its own price.'
              : 'Each combination customers can pick is a variant, with its own stock. Orders reduce stock automatically; a variant at 0 can’t be bought.'
          }
          aside={
            <p className="asec-total">
              {form.variants.length} variant{form.variants.length === 1 ? '' : 's'}
              {restaurant ? '' : ' · '}
              {restaurant ? null : <b>{stockTotal}</b>}
              {restaurant ? '' : ' in stock'}
            </p>
          }
        >
          {restaurant && (
            <div className="asec-row" data-testid="menu-available">
              <span>
                <b>Available now</b>
                <small>
                  Switch off when the kitchen has run out. Shoppers see it as not available.
                </small>
              </span>
              <Switch
                label="Available now"
                checked={form.available !== false}
                onChange={(value) => set({ available: value })}
              />
            </div>
          )}
          <div className="asec-row">
            <span>
              <b>This product has options</b>
              <small>
                {restaurant
                  ? 'Switch on for portion sizes or other choices. Off for a single dish.'
                  : 'Switch on for sizes, colours or other choices. Off for a single item, like one medicine or one gadget: just enter the stock.'}
              </small>
            </span>
            <Switch
              label="This product has options"
              checked={!simple}
              onChange={(value) => toggleSimple(!value)}
            />
          </div>
          {simple ? (
            <div className="stack" style={{ gap: 12, maxWidth: 420 }}>
              {restaurant ? null : branches ? (
                <StockElsewhere />
              ) : (
                <Field
                  label="In stock"
                  icon="hash"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max={limits.stock}
                  value={plain.stock ?? 0}
                  data-testid="variant-stock"
                  onChange={(event) => setPlain({ stock: Number(event.target.value) })}
                />
              )}
              <Field
                label="SKU"
                optional
                icon="tag"
                maxLength={limits.sku}
                value={plain.sku || ''}
                data-testid="variant-sku"
                onChange={(event) => setPlain({ sku: event.target.value })}
              />
              <Field
                label="Barcode"
                optional
                icon="hash"
                value={plain.barcode || ''}
                data-testid="variant-barcode"
                onChange={(event) => setPlain({ barcode: event.target.value })}
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                data-add-variant
                onClick={startOptions}
              >
                <Icon name="plus" /> Add sizes or colours
              </button>
            </div>
          ) : (
            <>
              <VariantGenerator
                sizeOptions={sizeOptions}
                colorOptions={colorOptions}
                extras={extras}
                variants={form.variants}
                onChange={(variants) => set({ variants })}
              />
              <VariantEditor
                variants={form.variants}
                colorOptions={colorOptions}
                sizeOptions={sizeOptions}
                extras={extras}
                costBase={form.cost_price}
                basePrice={form.price}
                askAll={!!form.price_on_request && !(form.upcoming && form.price_tba)}
                onChange={(variants) => set({ variants })}
              />
              {!form.variants.length && (
                <Callout tone="warn" title="No stock yet">
                  Add the options customers can pick above, or switch “This product has options” off
                  for a single item.
                </Callout>
              )}
            </>
          )}
        </FormSection>
      </Lock>

      <MoreDetails />
      <PricingDetails form={form} set={set} lock={locks} />
      <DescriptionCard form={form} set={set} lock={locks} />

      <Lock locked={locks.details}>
        <FormSection
          optional
          title="Photos"
          summary={
            form.images?.length
              ? `${form.images.length} photo${form.images.length === 1 ? '' : 's'}`
              : 'No photos yet. Shoppers buy what they can see'
          }
          description="Shoppers buy what they can see. The first photo is the cover shown on cards and in search."
        >
          <ImageEditor images={form.images} onChange={(images) => set({ images })} />
        </FormSection>
        <FormSection
          optional
          title="Video"
          summary={form.video_url ? 'Video added' : 'None'}
          description="Optional. A short demo or unboxing shown under the photos. For anything longer than half a minute, paste a YouTube or Vimeo link."
        >
          <VideoField
            label="Product video"
            value={form.video_url || ''}
            onChange={(value) => set({ video_url: value })}
          />
        </FormSection>
      </Lock>

      <Lock locked={locks.details}>
        <FormSection
          optional
          title="Filters & attributes"
          summary={form.value_ids?.length ? `${form.value_ids.length} selected` : 'None selected'}
          description="Tags like Brand or Material. They decide where the product appears when shoppers use the filter panel."
        >
          <AttributePickers
            filters={filters}
            valueIds={form.value_ids}
            onChange={(value_ids) => set({ value_ids })}
            onFiltersChanged={onFiltersChanged}
          />
        </FormSection>

        <ProductLaunch form={form} set={set} productId={initial?.id} />

        <FormSection
          optional
          title="Visibility"
          summary={`${form.is_active ? 'Shown in store' : 'Draft, hidden from shoppers'}${form.is_featured ? ' · Recommended' : ''}`}
          description="Control who can see this product and where it is promoted."
        >
          <div className="asec-row">
            <span>
              <b>Show in store</b>
              <small>
                Turn off to keep it as a draft. Shoppers can’t see or buy it, and you keep all its
                details.
              </small>
            </span>
            <Switch
              label="Show in store"
              checked={form.is_active}
              onChange={(value) => set({ is_active: value })}
            />
          </div>
          <div className="asec-row">
            <span>
              <b>Recommended</b>
              <small>
                Shown first when shoppers sort by “Recommended”, and in featured areas of the home
                page.
              </small>
            </span>
            <Switch
              label="Recommended"
              checked={form.is_featured}
              onChange={(value) => set({ is_featured: value })}
            />
          </div>
          {stockOn && (
            <div className="asec-row">
              <span>
                <b>Has an expiry date</b>
                <small>
                  Stock is kept in batches with an expiry date. The batch that expires first is sold
                  first, and expired stock is taken off the shelf for you. Medicines, food and
                  cosmetics usually need this.
                </small>
              </span>
              <Switch
                label="Has an expiry date"
                checked={!!form.has_expiry}
                onChange={(value) => set({ has_expiry: value })}
              />
            </div>
          )}
          {rxOn && (
            <div className="asec-row">
              <span>
                <b>Prescription required</b>
                <small>
                  Shoppers must upload a doctor’s prescription, and a pharmacist approves it, before
                  the order is confirmed. The till asks for it too.
                </small>
              </span>
              <Switch
                label="Prescription required"
                checked={!!form.rx_required}
                onChange={(value) => set({ rx_required: value })}
              />
            </div>
          )}
        </FormSection>
      </Lock>

      <SaveBar
        dirty={dirty || !initial}
        busy={busy}
        label={initial ? 'Save product' : 'Create product'}
        onCancel={() => window.history.back()}
        cancelLabel={dirty ? 'Discard' : 'Back'}
      >
        {!initial && (
          <Button
            type="button"
            variant="soft"
            data-save-another
            disabled={busy}
            onClick={() => submit(null, true)}
          >
            Save & add another
          </Button>
        )}
      </SaveBar>
    </form>
  );
}
