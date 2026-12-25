// The customers report. Draws the report, and builds the table for "Save as CSV".
import { Table, Tile, day, money, num, withId } from './ReportParts.jsx';

export function Customers({ data }) {
  const { totals } = data;
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Customers"
          value={num(totals.customers)}
          hint={`${num(totals.repeat)} came back more than once`}
        />
        <Tile label="Orders" value={num(totals.orders)} />
        <Tile label="Spent" value={money(totals.spent)} />
      </div>
      <Table
        rows={withId(data.rows)}
        empty="No customers match."
        columns={[
          {
            key: 'name',
            label: 'Customer',
            primary: true,
            render: (item) => (
              <>
                {item.name}
                <br />
                <span className="muted">
                  {item.phone}
                  {item.account ? ' · has an account' : ''}
                </span>
              </>
            ),
          },
          { key: 'orders', label: 'Orders', align: 'right' },
          { key: 'spent', label: 'Spent', align: 'right', render: (item) => money(item.spent) },
          {
            key: 'average',
            label: 'Average',
            align: 'right',
            render: (item) => money(item.average),
          },
          { key: 'last', label: 'Last order', render: (item) => day(item.last) },
        ]}
      />
      {data.total > data.rows.length && (
        <p className="rp-sub">
          Showing {data.rows.length} of {data.total} customers.
        </p>
      )}
    </>
  );
}

export const customersCsv = (data) => ({
  head: [
    'Customer',
    'Phone',
    'Has account',
    'Orders',
    'Spent',
    'Average order',
    'First order',
    'Last order',
  ],
  rows: data.rows.map((row) => [
    row.name,
    row.phone,
    row.account ? 'Yes' : 'No',
    row.orders,
    row.spent,
    row.average,
    row.first,
    row.last,
  ]),
});
