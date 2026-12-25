// The stock report. Draws the report, and builds the table for "Save as CSV".
import { Table, Tile, money, num, withId } from './ReportParts.jsx';

export function Stock({ data }) {
  const { totals } = data;
  return (
    <>
      <div className="rp-tiles" data-testid="rp-stock-totals">
        <Tile
          hero
          label="Stock at cost"
          value={money(totals.cost_value)}
          hint={
            totals.missing_cost
              ? `${totals.missing_cost} item${totals.missing_cost === 1 ? '' : 's'} with stock have no purchase price`
              : undefined
          }
        />
        <Tile label="Stock at selling price" value={money(totals.retail_value)} />
        <Tile
          label="Units on the shelf"
          value={num(totals.units)}
          hint={`${num(totals.variants)} variants`}
        />
        <Tile label="Sold out" value={num(totals.out)} />
        <Tile label={`Low (${totals.threshold} or fewer)`} value={num(totals.low)} />
      </div>
      <Table
        rows={withId(data.rows)}
        empty="Nothing matches these filters."
        columns={[
          {
            key: 'name',
            label: 'Product',
            primary: true,
            render: (item) => (
              <>
                {item.name}
                {item.option ? (
                  <>
                    <br />
                    <span className="muted">{item.option}</span>
                  </>
                ) : null}
                {!item.active ? (
                  <>
                    <br />
                    <span className="muted">Hidden from the shop</span>
                  </>
                ) : null}
              </>
            ),
          },
          { key: 'category', label: 'Category' },
          { key: 'sku', label: 'SKU', render: (item) => item.sku || '—' },
          { key: 'stock', label: 'In stock', align: 'right', render: (item) => num(item.stock) },
          { key: 'price', label: 'Price', align: 'right', render: (item) => money(item.price) },
          {
            key: 'cost_value',
            label: 'At cost',
            align: 'right',
            render: (item) => (item.cost_value === null ? '—' : money(item.cost_value)),
          },
          {
            key: 'retail_value',
            label: 'At price',
            align: 'right',
            render: (item) => money(item.retail_value),
          },
        ]}
      />
      {data.total > data.rows.length && (
        <p className="rp-sub">
          Showing {data.rows.length} of {data.total}. Use the filters to narrow it.
        </p>
      )}
    </>
  );
}

export const stockCsv = (data) => ({
  head: [
    'Product',
    'Option',
    'Category',
    'SKU',
    'In stock',
    'Price',
    'Stock at cost',
    'Stock at price',
  ],
  rows: data.rows.map((row) => [
    row.name,
    row.option,
    row.category,
    row.sku,
    row.stock,
    row.price,
    row.cost_value ?? '',
    row.retail_value,
  ]),
});
