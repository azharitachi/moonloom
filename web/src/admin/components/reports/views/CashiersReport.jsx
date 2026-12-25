// The cashiers report. Draws the report, and builds the table for "Save as CSV".
import { Table, Tile, money, num, withId } from './ReportParts.jsx';

export function Cashiers({ data }) {
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Counter sales"
          value={money(data.totals.sales)}
          hint={`${num(data.totals.sales_count)} sales`}
        />
        <Tile label="Paid back" value={money(data.totals.refunds)} />
      </div>
      <Table
        rows={withId(data.rows)}
        empty="No counter sales in this period."
        columns={[
          {
            key: 'name',
            label: 'Cashier',
            primary: true,
            render: (cashier) => (
              <>
                {cashier.name}
                {cashier.branch ? (
                  <>
                    <br />
                    <span className="muted">{cashier.branch}</span>
                  </>
                ) : null}
              </>
            ),
          },
          { key: 'sales_count', label: 'Sales', align: 'right' },
          { key: 'sales', label: 'Taken', align: 'right', render: (item) => money(item.sales) },
          {
            key: 'average',
            label: 'Average',
            align: 'right',
            render: (item) => money(item.average),
          },
          {
            key: 'discounts',
            label: 'Discounts',
            align: 'right',
            render: (item) => money(item.discounts),
          },
          {
            key: 'refunds',
            label: 'Refunds',
            align: 'right',
            render: (item) =>
              `${money(item.refunds)}${item.refunds_count ? ` (${item.refunds_count})` : ''}`,
          },
          { key: 'net', label: 'Net', align: 'right', render: (item) => money(item.net) },
        ]}
      />
    </>
  );
}

export const cashiersCsv = (data) => ({
  head: ['Cashier', 'Branch', 'Sales', 'Taken', 'Average', 'Discounts', 'Refunds', 'Net'],
  rows: data.rows.map((row) => [
    row.name,
    row.branch,
    row.sales_count,
    row.sales,
    row.average,
    row.discounts,
    row.refunds,
    row.net,
  ]),
});
