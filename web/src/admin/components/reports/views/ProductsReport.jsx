// The products report. Draws the report, and builds the table for "Save as CSV".
import { Table, Tile, money, num, withId } from './ReportParts.jsx';

export function Products({ data }) {
  const { totals } = data;
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Product sales"
          value={money(totals.revenue)}
          hint={`${num(totals.units)} items`}
        />
        <Tile label="Products sold" value={num(totals.products)} />
        <Tile
          label="Profit"
          value={money(totals.profit)}
          hint={
            totals.unknown_units
              ? `${num(totals.unknown_units)} items have no purchase price`
              : undefined
          }
        />
      </div>
      <Table
        rows={withId(data.rows)}
        empty="No products sold in this period."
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
              </>
            ),
          },
          { key: 'category', label: 'Category' },
          { key: 'units', label: 'Sold', align: 'right', render: (item) => num(item.units) },
          { key: 'orders', label: 'Orders', align: 'right' },
          { key: 'revenue', label: 'Sales', align: 'right', render: (item) => money(item.revenue) },
          {
            key: 'average_price',
            label: 'Avg price',
            align: 'right',
            render: (item) => money(item.average_price),
          },
          {
            key: 'profit',
            label: 'Profit',
            align: 'right',
            render: (item) => (item.profit === null ? '—' : money(item.profit)),
          },
        ]}
      />
      {data.total > data.rows.length && (
        <p className="rp-sub">
          Showing the top {data.rows.length} of {data.total}. Narrow the filters or save as CSV for
          the shown rows.
        </p>
      )}
    </>
  );
}

export const productsCsv = (data) => ({
  head: ['Product', 'Option', 'Category', 'Sold', 'Orders', 'Sales', 'Average price', 'Profit'],
  rows: data.rows.map((row) => [
    row.name,
    row.option,
    row.category,
    row.units,
    row.orders,
    row.revenue,
    row.average_price,
    row.profit ?? '',
  ]),
});
