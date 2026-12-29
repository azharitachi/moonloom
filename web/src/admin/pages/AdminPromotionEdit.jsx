import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../api/adminApi.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import ItemsEditor from '../components/promo/ItemsEditor.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import FormSection, {
  DetailsProvider,
  MoreDetails,
  useDetails,
} from '../../shared/components/ui/FormSection.jsx';
import SaveBar from '../../shared/components/ui/SaveBar.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { ErrorMessage, Skeleton } from '../../shared/components/ui/Feedback.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { useFetch } from '../../shared/hooks/useFetch.js';
import { formatPrice } from '../../shared/lib/format.js';
import { LIMITS as limits } from '../../shared/lib/limits.js';
import { toLocalInput } from '../lib/dates.js';
import VideoField from '../components/VideoField.jsx';

const KINDS = [
  ['product', 'Product sale', 'Take a percentage or amount off one or more products.'],
  ['variant', 'Variant sale', 'Discount only one size/colour of a product.'],
  ['bundle', 'Bundle', 'Sell several products together at a lower price.'],
  ['order', 'Whole order', 'Money off the entire order, often with a code.'],
];
const TYPES = {
  bundle: [
    ['percent', '% off the set'],
    ['amount', 'Rs. off the set'],
    ['fixed', 'Fixed set price'],
  ],
  other: [
    ['percent', 'Percent off'],
    ['amount', 'Rs. off'],
  ],
};

const toIso = (value) => (value ? new Date(value).toISOString() : null);
const BLANK = {
  kind: 'product',
  name: '',
  description: '',
  badge: '',
  video_url: '',
  type: 'percent',
  value: '',
  items: [],
  starts_at: '',
  ends_at: '',
  code: '',
  min_order: '',
  usage_limit: '',
  is_active: true,
};

function example(discount) {
  const number = Number(discount.value);
  if (!number) return null;
  if (discount.type === 'percent')
    return `A Rs. 2,000 item becomes ${formatPrice(Math.round((2000 * (100 - number)) / 100))}.`;
  if (discount.type === 'amount')
    return `A Rs. 2,000 item becomes ${formatPrice(Math.max(0, 2000 - number))}.`;
  return `The whole set sells for ${formatPrice(number)}.`;
}

function Form({ initial, id }) {
  return (
    <DetailsProvider>
      <FormBody initial={initial} id={id} />
    </DetailsProvider>
  );
}

function FormBody({ initial, id }) {
  const { reveal } = useDetails();
  const nav = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [file, setFile] = useState(initial);
  const [dirty, setDirty] = useState(!id);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (patch) => {
    setFile((previous) => ({ ...previous, ...patch }));
    setDirty(true);
  };
  const pickKind = (kind) =>
    set({
      kind,
      items: [],
      type: kind !== 'bundle' && file.type === 'fixed' ? 'percent' : file.type,
    });
  const preset = (days) => {
    const date = new Date();
    const currentDate = new Date(date.getTime() + days * 864e5);
    set({
      starts_at: toLocalInput(date.toISOString()),
      ends_at: toLocalInput(currentDate.toISOString()),
    });
  };
  const genCode = () =>
    set({
      code: `${
        (file.name || 'SAVE')
          .replace(/[^A-Za-z0-9]/g, '')
          .slice(0, 6)
          .toUpperCase() || 'SAVE'
      }${Math.floor(10 + Math.random() * 90)}`,
    });

  const save = async (event) => {
    event?.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const body = {
        ...file,
        value: Number(file.value),
        starts_at: toIso(file.starts_at),
        ends_at: toIso(file.ends_at),
        min_order: Number(file.min_order) || 0,
        usage_limit: file.usage_limit === '' ? null : Number(file.usage_limit),
        items:
          file.kind === 'order'
            ? []
            : file.items.map((item) => ({
                product_id: item.product_id,
                variant_id: item.variant_id || null,
                qty: item.qty,
              })),
      };
      if (id) await adminApi.discounts.update(id, body);
      else await adminApi.discounts.create(body);
      toast('Promotion saved');
      nav('/admin/promotions');
    } catch (error) {
      setErr(error.message);
      reveal(); // the problem may be in a folded card
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (
      !(await confirm({
        title: 'Delete this promotion?',
        text: 'Shoppers stop seeing it straight away. Past orders keep the discount they received. To pause it, switch it off instead.',
        confirmLabel: 'Delete',
        danger: true,
      }))
    )
      return;
    await adminApi.discounts.remove(id);
    toast('Promotion deleted');
    nav('/admin/promotions');
  };
  const types = file.kind === 'bundle' ? TYPES.bundle : TYPES.other;

  return (
    <form onSubmit={save} className="stack admin-form-stack" style={{ gap: 16 }}>
      <ErrorMessage message={err} />
      <FormSection title="What is it for?" description="Choose what the offer applies to.">
        <div className="kind-grid">
          {KINDS.map(([key, text, data]) => (
            <button
              type="button"
              key={key}
              className={`kind-card${file.kind === key ? ' on' : ''}`}
              aria-pressed={file.kind === key}
              onClick={() => pickKind(key)}
            >
              <strong>{text}</strong>
              <span>{data}</span>
            </button>
          ))}
        </div>
      </FormSection>

      <FormSection title="Name" description="Shoppers see this on the store.">
        <Field
          label="Name"
          maxLength={limits.promoName}
          required
          value={file.name}
          onChange={(event) => set({ name: event.target.value })}
          example="Eid Sale, Winter Bundle"
        />
      </FormSection>

      {file.kind !== 'order' && (
        <FormSection
          title={file.kind === 'bundle' ? 'Bundle items' : 'Products'}
          description={
            file.kind === 'variant'
              ? 'Pick each product, then the exact variant to discount.'
              : file.kind === 'bundle'
                ? 'Shoppers get the bundle price when they buy all of these together.'
                : 'Every variant of these products is discounted.'
          }
        >
          <ItemsEditor kind={file.kind} items={file.items} onChange={(items) => set({ items })} />
        </FormSection>
      )}

      <FormSection title="Discount" description="How much is taken off.">
        <Segmented
          options={types.map(([value, label]) => ({ value, label }))}
          value={file.type}
          onChange={(type) => set({ type })}
        />
        <Field
          label={
            file.type === 'percent' ? 'Percent' : file.type === 'fixed' ? 'Set price' : 'Amount'
          }
          type="number"
          min="1"
          max={file.type === 'percent' ? limits.promoPercent : limits.promoMoney}
          required
          value={file.value}
          prefix={file.type === 'percent' ? undefined : 'Rs.'}
          suffix={file.type === 'percent' ? '%' : undefined}
          onChange={(event) => set({ value: event.target.value })}
          hint={example(file) || undefined}
        />
        {file.kind === 'order' && (
          <Field
            label="Minimum order"
            max={limits.promoMoney}
            optional
            type="number"
            min="0"
            prefix="Rs."
            value={file.min_order}
            onChange={(event) => set({ min_order: event.target.value })}
            hint="Leave empty for no minimum."
          />
        )}
      </FormSection>

      <MoreDetails hint="Optional. Nothing here is needed to save the promotion." />
      <FormSection
        optional
        title="Shop display"
        summary={
          [
            file.description && 'Short note',
            file.badge && `Badge “${file.badge}”`,
            file.video_url && 'Video',
          ]
            .filter(Boolean)
            .join(' · ') || 'Short note, badge, video'
        }
        description="How the offer looks to shoppers."
      >
        <Field
          label="Short note"
          maxLength={limits.promoNote}
          optional
          hint="One line shown on the product page and Deals page."
          value={file.description}
          onChange={(event) => set({ description: event.target.value })}
        />
        <Field
          label="Badge"
          optional
          hint="Tiny label on product cards."
          value={file.badge}
          maxLength={20}
          onChange={(event) => set({ badge: event.target.value })}
          example="EID SALE"
        />
        <VideoField
          label="Video"
          value={file.video_url || ''}
          onChange={(value) => set({ video_url: value })}
          hint="Optional. Shown with the offer on the Offers page. Upload a short clip (up to 25 MB), or paste a YouTube or Vimeo link."
        />
      </FormSection>
      <FormSection
        optional
        title="Schedule"
        summary={
          file.starts_at || file.ends_at
            ? `${file.starts_at ? file.starts_at.replace('T', ' ') : 'Now'} to ${file.ends_at ? file.ends_at.replace('T', ' ') : 'until switched off'}`
            : 'Always on'
        }
        description="Leave both empty to keep it on until you switch it off."
      >
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Button type="button" variant="ghost" size="sm" onClick={() => preset(3)}>
            Next 3 days
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => preset(7)}>
            Next 7 days
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => preset(30)}>
            Next 30 days
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => set({ starts_at: '', ends_at: '' })}
          >
            Always on
          </Button>
        </div>
        <div className="row-2">
          <Field
            label="Starts"
            optional
            type="datetime-local"
            value={file.starts_at}
            onChange={(event) => set({ starts_at: event.target.value })}
          />
          <Field
            label="Ends"
            optional
            type="datetime-local"
            value={file.ends_at}
            onChange={(event) => set({ ends_at: event.target.value })}
          />
        </div>
      </FormSection>

      <FormSection
        optional
        title="Promo code"
        summary={file.code ? `Code ${file.code}` : 'No code: applies automatically'}
        description="Optional. With a code, the offer applies only when the shopper types it at checkout."
      >
        <Field
          label="Code"
          maxLength={limits.promoCode.max}
          optional
          value={file.code}
          onChange={(event) => set({ code: event.target.value.toUpperCase() })}
          example="EID25"
        />
        <div>
          <Button type="button" variant="ghost" size="sm" onClick={genCode}>
            <Icon name="tag" /> Suggest a code
          </Button>
        </div>
        <Field
          label="Usage limit"
          max={limits.promoUses}
          optional
          type="number"
          min="1"
          value={file.usage_limit}
          onChange={(event) => set({ usage_limit: event.target.value })}
          hint="Stops after this many orders."
        />
      </FormSection>

      <FormSection optional title="Visibility" summary={file.is_active ? 'Active' : 'Paused'}>
        <label className="row between">
          <span>
            <strong>Active</strong>
            <br />
            <span className="muted">Switch off to pause without deleting.</span>
          </span>
          <Switch
            checked={file.is_active}
            onChange={(value) => set({ is_active: value })}
            label="Active"
          />
        </label>
        {id && (
          <Button type="button" variant="danger" size="sm" onClick={remove}>
            <Icon name="trash" /> Delete promotion
          </Button>
        )}
      </FormSection>

      <SaveBar
        dirty={dirty}
        busy={busy}
        label="Save promotion"
        onCancel={() => nav('/admin/promotions')}
        cancelLabel="Back"
      />
    </form>
  );
}

export default function AdminPromotionEdit() {
  const { id } = useParams();
  const { data, loading, error } = useFetch(
    () => (id ? adminApi.discounts.get(id) : Promise.resolve(null)),
    [id],
  );
  if (loading)
    return (
      <div className="stack">
        <Skeleton height={48} />
        <Skeleton height={240} />
      </div>
    );
  if (error) return <ErrorMessage message={error} />;
  const discount = data?.discount;
  const initial = discount
    ? {
        ...BLANK,
        ...discount,
        description: discount.description || '',
        badge: discount.badge || '',
        video_url: discount.video_url || '',
        code: discount.code || '',
        value: discount.value,
        min_order: discount.min_order || '',
        usage_limit: discount.usage_limit ?? '',
        starts_at: toLocalInput(discount.starts_at),
        ends_at: toLocalInput(discount.ends_at),
        items: discount.items,
      }
    : BLANK;
  return (
    <>
      <PageHeader
        title={discount ? discount.name : 'New promotion'}
        subtitle="Pick what it covers, set the discount and when it runs."
      />
      {discount?.used_count > 0 && (
        <Callout tone="info">
          Used on {discount.used_count} order{discount.used_count === 1 ? '' : 's'} so far.
        </Callout>
      )}
      <Form key={id || 'new'} initial={initial} id={id} />
    </>
  );
}
