// The products tab: how each product is taxed for FBR.
import { useEffect, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import DataTable from '../DataTable.jsx';
import Badge from '../ui/Badge.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage, PageSkeleton } from '../../../shared/components/ui/Feedback.jsx';
import Pagination from '../../../shared/components/ui/Pagination.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { useList } from './shared.js';

export const NONE = (label) => ({ value: '', label });

const detail = (item) =>
  [item.hs_code, item.rate, item.sale_type, item.uom].filter(Boolean).join(' · ') ||
  'No tax details';

export function ProductTax({ defaults }) {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [edit, setEdit] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState('');
  const toast = useToast();
  const uoms = useList('uom');
  const saleTypes = useList('saletypes');
  const rates = useList('rates', { sale_type: form.sale_type });
  const load = () =>
    adminApi.fbr
      .products({ q: query, filter, page })
      .then(setResult)
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    setPage(1);
  }, [query, filter]);
  useEffect(() => {
    load();
  }, [query, filter, page]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = async (item) => {
    const product = await adminApi.fbr.product(item.id);
    setForm({ hs_code: '', uom: '', sale_type: '', rate: '', ...(product.own || {}) });
    setEdit(item);
  };
  const save = async (clear) => {
    try {
      await adminApi.fbr.saveProduct(
        edit.id,
        clear ? { hs_code: '', uom: '', sale_type: '', rate: '' } : form,
      );
      toast(clear ? 'Back to the store defaults' : 'Tax details saved');
      setEdit(null);
      load();
    } catch (failure) {
      setError(failure.message);
    }
  };
  const counts = result?.counts;
  return (
    <div className="stack" style={{ gap: 12 }}>
      <p className="muted">
        Each product is sent with the store defaults from Setup unless you give it its own details
        here. Open a product to change its HS code, unit, sale type or rate, or to go back to the
        defaults.
      </p>
      <ErrorMessage message={error} />
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: counts ? `All (${counts.all})` : 'All' },
            { value: 'custom', label: counts ? `Own details (${counts.custom})` : 'Own details' },
            { value: 'missing', label: counts ? `Incomplete (${counts.missing})` : 'Incomplete' },
          ]}
        />
        <Field
          label="Find a product"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          data-testid="fbr-pq"
        />
      </div>
      {counts && counts.missing > 0 && (
        <Callout
          tone="warn"
          title={`${counts.missing} product${counts.missing === 1 ? ' has' : 's have'} incomplete tax details`}
        >
          FBR rejects a sale that includes them. Set the store defaults under Setup, or give each
          its own details.
        </Callout>
      )}
      {!result ? (
        <PageSkeleton />
      ) : (
        <>
          <DataTable
            rows={result.items}
            empty="No products match."
            onRowClick={open}
            columns={[
              { key: 'name', label: 'Product', primary: true },
              {
                key: 'd',
                label: 'Sent as',
                render: (item) => <span className="muted">{detail(item)}</span>,
              },
              {
                key: 's',
                label: '',
                align: 'right',
                render: (item) =>
                  !item.complete ? (
                    <Badge tone="danger">Incomplete</Badge>
                  ) : item.own ? (
                    <Badge tone="info">Own details</Badge>
                  ) : (
                    <Badge tone="neutral">Store default</Badge>
                  ),
              },
            ]}
          />
          <Pagination page={page} total={result.total} limit={25} onChange={setPage} />
        </>
      )}
      <Sheet
        open={!!edit}
        onClose={() => setEdit(null)}
        variant="drawer"
        title={edit ? `Sales tax: ${edit.name}` : ''}
        footer={
          <>
            {edit?.own && (
              <Button variant="ghost" onClick={() => save(true)} data-testid="fbr-use-defaults">
                Use store defaults
              </Button>
            )}
            <Button variant="ghost" onClick={() => setEdit(null)}>
              Cancel
            </Button>
            <Button onClick={() => save(false)} data-testid="fbr-save-product">
              Save
            </Button>
          </>
        }
      >
        <div className="stack" style={{ gap: 10 }}>
          <p className="muted">Leave a field empty to use the store default for it.</p>
          <Field
            label="HS code"
            placeholder={defaults.hs_code || ''}
            value={form.hs_code || ''}
            onChange={(event) => setForm({ ...form, hs_code: event.target.value })}
            data-testid="fbr-p-hs"
          />
          <Select
            label="Unit"
            value={form.uom || ''}
            onChange={(value) => setForm({ ...form, uom: value })}
            options={[NONE(`Store default${defaults.uom ? ` (${defaults.uom})` : ''}`), ...uoms]}
          />
          <Select
            label="Sale type"
            value={form.sale_type || ''}
            onChange={(value) => setForm({ ...form, sale_type: value })}
            options={[
              NONE(`Store default${defaults.sale_type ? ` (${defaults.sale_type})` : ''}`),
              ...saleTypes,
            ]}
          />
          <Select
            label="Tax rate"
            value={form.rate || ''}
            onChange={(value) => setForm({ ...form, rate: value })}
            options={[NONE(`Store default${defaults.rate ? ` (${defaults.rate})` : ''}`), ...rates]}
          />
        </div>
      </Sheet>
    </div>
  );
}
