import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import { Skeleton, ErrorMessage } from '../../shared/components/ui/Feedback.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import { adminApi } from '../api/adminApi.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import ProductForm from '../components/ProductForm.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { noticeText } from '../../shared/lib/launch.js';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { useFetch } from '../../shared/hooks/useFetch.js';
import { useSettings } from '../../shared/hooks/useSettings.js';
import { useAccess } from '../hooks/useAccess.jsx';
import { toLocalInput } from '../lib/dates.js';

// product.launch ({ launch_at, price_tba, teaser } or null) -> the form's flat fields
const launchFields = (launch) => ({
  upcoming: !!launch,
  launch_at: toLocalInput(launch?.launch_at),
  price_tba: !!launch?.price_tba,
  teaser: launch ? !!launch.teaser : true,
});

export default function AdminProductEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const { can } = useAccess();
  const { stock: stockOn } = useSettings();
  const { data, loading, error } = useFetch(async () => {
    const [cats, filters, product, expiry] = await Promise.all([
      adminApi.categories.list({ all: 1 }),
      adminApi.filters.list(),
      id ? adminApi.products.get(id) : Promise.resolve(null),
      id && stockOn ? adminApi.productExpiry.get(id) : Promise.resolve(null),
    ]);
    return {
      categories: cats.items,
      filters: filters.items,
      product: product?.product && { ...product.product, has_expiry: !!expiry?.has_expiry },
    };
  }, [id]);

  // categories and filters made from this page, kept until the page's own lists are fetched again
  const [made, setMade] = useState({ categories: [], filters: null });
  const [round, setRound] = useState(0);
  const [carry, setCarry] = useState({});
  const save = async (body, another) => {
    let notices = [];
    let saved;
    if (id) {
      const update = await adminApi.products.update(id, body);
      notices = update.notices || [];
      saved = update.product;
    } else saved = (await adminApi.products.create(body)).product;
    // "has an expiry date" is kept next to the stock (it needs stock tracking); save it after the product itself
    if (stockOn && saved?.id && !!body.has_expiry !== !!data.product?.has_expiry)
      await adminApi.productExpiry.set(saved.id, !!body.has_expiry);
    for (const notice of notices) toast(noticeText(notice));
    if (another) {
      // keep the category (data entry usually comes in batches), clear everything else, and start typing again
      setCarry({ category_id: body.category_id });
      setRound((previousRound) => previousRound + 1);
      toast(`“${body.name}” saved. Next product:`);
      window.scrollTo({ top: 0 });
      setTimeout(() => document.querySelector('.admin-main input')?.focus(), 80);
      return;
    }
    toast('Product saved');
    navigate('/admin/products');
  };
  const remove = async () => {
    if (
      !(await confirm({
        title: 'Delete this product?',
        text: 'A product that was never ordered is deleted for good. One that has orders (or bookings) is archived instead: hidden from the store and the lists, and kept with your order history. To only hide it for now, switch off “Show in store”.',
        confirmLabel: 'Delete product',
        danger: true,
      }))
    )
      return;
    const done = await adminApi.products.remove(id);
    toast(done.archived ? 'Product archived: it has orders, so it was kept' : 'Product deleted');
    navigate('/admin/products');
  };

  if (loading)
    return (
      <div className="stack">
        <Skeleton height={48} />
        <Skeleton height={260} />
        <Skeleton height={200} />
      </div>
    );
  if (error) return <ErrorMessage message={error} />;
  const currentProduct = data.product;
  const initial = currentProduct && {
    ...currentProduct,
    ...launchFields(currentProduct.launch),
    category_id: currentProduct.category_id || '',
    compare_at_price: currentProduct.compare_at_price || '',
    cost_price: currentProduct.cost_price ?? '',
    tax_rate: currentProduct.tax_rate ?? '',
    images: currentProduct.images || [],
    video_url: currentProduct.video_url || '',
    value_ids: currentProduct.value_ids || [],
    variants: currentProduct.variants || [],
  };
  return (
    <>
      <PageHeader
        title={id ? currentProduct.name || 'Edit product' : 'New product'}
        subtitle={
          currentProduct?.archived_at
            ? 'Archived: hidden from the store and the lists, and kept with its order history. Switch on “Show in store” and save to bring it back.'
            : id
              ? 'Change anything, then save. Changes go live in the store straight away.'
              : 'Fill in the basics, add photos and stock, then create it. You can hide it as a draft until you are ready.'
        }
      >
        {id && !currentProduct?.archived_at && can('products.delete') && (
          <Button variant="danger" size="sm" onClick={remove}>
            <Icon name="trash" /> Delete
          </Button>
        )}
      </PageHeader>
      <ProductForm
        key={round}
        initial={initial}
        defaults={carry}
        categories={[
          ...data.categories,
          ...made.categories.filter(
            (item) => !data.categories.some((known) => known.id === item.id),
          ),
        ]}
        filters={made.filters || data.filters}
        onCategoryCreated={(category) =>
          setMade((before) => ({ ...before, categories: [...before.categories, category] }))
        }
        onFiltersChanged={(items) => setMade((before) => ({ ...before, filters: items }))}
        onSave={save}
      />
    </>
  );
}
