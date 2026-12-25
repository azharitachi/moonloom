// The sales-by-location report. Draws the report, and builds the table for "Save as CSV".
import { pct } from '../../../lib/reports.js';
import { Bars, Table, Tile, money, num, withId } from './ReportParts.jsx';

export function Locations({ data }) {
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Sales"
          value={money(data.totals.sales)}
          hint={`${num(data.totals.orders)} orders in ${num(data.totals.cities)} cit${data.totals.cities === 1 ? 'y' : 'ies'}`}
        />
      </div>
      <div className="rp-card">
        <h3>Biggest cities</h3>
        {data.rows.length ? (
          <Bars
            rows={data.rows.slice(0, 8)}
            value={(item) => item.sales}
            label={(item) => item.name}
          />
        ) : (
          <p className="muted">No orders in this period.</p>
        )}
      </div>
      <Table
        rows={withId(data.rows, (row) => row.name)}
        empty="No orders in this period."
        columns={[
          { key: 'name', label: 'City', primary: true },
          { key: 'orders', label: 'Orders', align: 'right' },
          { key: 'sales', label: 'Sales', align: 'right', render: (item) => money(item.sales) },
          { key: 'share', label: 'Share', align: 'right', render: (item) => pct(item.share) },
          {
            key: 'average',
            label: 'Average',
            align: 'right',
            render: (item) => money(item.average),
          },
        ]}
      />
    </>
  );
}

export const locationsCsv = (data) => ({
  head: ['City', 'Orders', 'Sales', 'Share %', 'Average order'],
  rows: data.rows.map((row) => [row.name, row.orders, row.sales, row.share ?? '', row.average]),
});
