// The sales tax report. Draws the report, and builds the table for "Save as CSV".
import { Table, Tile, money, num, withId } from './ReportParts.jsx';

// Tax collected, by day, for the orders the filters pick.
export function Tax({ data }) {
  const { totals } = data;
  return (
    <>
      <div className="rp-tiles" data-testid="rp-tax">
        <Tile
          hero
          label="Tax collected"
          value={money(totals.tax)}
          hint={`${data.tax.label} at ${data.tax.rate}%, ${data.tax.includes ? 'inside the prices' : 'added at checkout'}`}
        />
        <Tile label="Sales" value={money(totals.sales)} hint={`${num(totals.orders)} orders`} />
        <Tile label="Sales before tax" value={money(totals.excluding_tax)} />
      </div>
      <p className="muted">
        For {data.tax.authority}. Tax on a sale is counted until the whole order is returned or
        cancelled. Confirm the figures with your accountant before you file.
      </p>
      <Table
        rows={withId(data.rows, (row) => row.day)}
        empty="No orders in this period."
        columns={[
          { key: 'day', label: 'Day', primary: true },
          { key: 'orders', label: 'Orders', align: 'right' },
          { key: 'sales', label: 'Sales', align: 'right', render: (item) => money(item.sales) },
          { key: 'tax', label: 'Tax', align: 'right', render: (item) => money(item.tax) },
        ]}
      />
    </>
  );
}

export const taxCsv = (data) => ({
  head: ['Day', 'Orders', 'Sales', 'Tax'],
  rows: data.rows.map((row) => [row.day, row.orders, row.sales, row.tax]),
});
