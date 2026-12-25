// The branches report. Draws the report, and builds the table for "Save as CSV".
import { Table, Tile, money, num, withId } from './ReportParts.jsx';

export function Branches({ data }) {
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Sales"
          value={money(data.totals.sales)}
          hint={`${num(data.totals.orders)} orders`}
        />
        <Tile label="Paid back" value={money(data.totals.refunds)} />
      </div>
      <Table
        rows={withId(data.rows)}
        empty="No sales in this period."
        columns={[
          { key: 'name', label: 'Branch', primary: true },
          { key: 'orders', label: 'Orders', align: 'right' },
          {
            key: 'how',
            label: 'Delivery / pickup / counter',
            render: (item) => `${item.delivery} / ${item.pickup} / ${item.counter}`,
          },
          { key: 'units', label: 'Items', align: 'right', render: (item) => num(item.units) },
          { key: 'sales', label: 'Sales', align: 'right', render: (item) => money(item.sales) },
          {
            key: 'refunds',
            label: 'Paid back',
            align: 'right',
            render: (item) => money(item.refunds),
          },
          { key: 'net', label: 'Net', align: 'right', render: (item) => money(item.net) },
        ]}
      />
    </>
  );
}

export const branchesCsv = (data) => ({
  head: ['Branch', 'Orders', 'Delivery', 'Pickup', 'Counter', 'Items', 'Sales', 'Refunds', 'Net'],
  rows: data.rows.map((row) => [
    row.name,
    row.orders,
    row.delivery,
    row.pickup,
    row.counter,
    row.units,
    row.sales,
    row.refunds,
    row.net,
  ]),
});
