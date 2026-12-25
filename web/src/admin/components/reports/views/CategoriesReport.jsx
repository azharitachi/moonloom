// The categories report. Draws the report, and builds the table for "Save as CSV".
import { pct } from '../../../lib/reports.js';
import { Bars, Table, Tile, money, num, withId } from './ReportParts.jsx';

export function Categories({ data }) {
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Product sales"
          value={money(data.totals.revenue)}
          hint={`${num(data.totals.units)} items`}
        />
      </div>
      <div className="rp-card">
        <h3>Share of sales</h3>
        {data.rows.length ? (
          <Bars rows={data.rows} value={(item) => item.revenue} label={(item) => item.name} />
        ) : (
          <p className="muted">Nothing sold in this period.</p>
        )}
      </div>
      <Table
        rows={withId(data.rows)}
        empty="No sales in this period."
        columns={[
          { key: 'name', label: 'Category', primary: true },
          { key: 'units', label: 'Sold', align: 'right', render: (item) => num(item.units) },
          { key: 'orders', label: 'Orders', align: 'right' },
          { key: 'revenue', label: 'Sales', align: 'right', render: (item) => money(item.revenue) },
          { key: 'share', label: 'Share', align: 'right', render: (item) => pct(item.share) },
          {
            key: 'profit',
            label: 'Profit',
            align: 'right',
            render: (item) => (item.unknown_units === item.units ? '—' : money(item.profit)),
          },
        ]}
      />
    </>
  );
}

export const categoriesCsv = (data) => ({
  head: ['Category', 'Sold', 'Orders', 'Sales', 'Share %', 'Profit'],
  rows: data.rows.map((row) => [
    row.name,
    row.units,
    row.orders,
    row.revenue,
    row.share ?? '',
    row.unknown_units === row.units ? '' : row.profit,
  ]),
});
