// The payment methods report. Draws the report, and builds the table for "Save as CSV".
import { pct } from '../../../lib/reports.js';
import { Table, Tile, money, num, withId } from './ReportParts.jsx';

export function Payments({ data }) {
  const cols = [
    { key: 'label', label: 'Method', primary: true },
    { key: 'orders', label: 'Orders', align: 'right' },
    { key: 'sales', label: 'Sales', align: 'right', render: (item) => money(item.sales) },
    { key: 'share', label: 'Share', align: 'right', render: (item) => pct(item.share) },
    { key: 'average', label: 'Average', align: 'right', render: (item) => money(item.average) },
  ];
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Sales"
          value={money(data.totals.sales)}
          hint={`${num(data.totals.orders)} orders`}
        />
      </div>
      <div className="rp-two">
        <div className="rp-card">
          <h3>By payment method</h3>
          <Table
            rows={withId(data.methods, (method) => method.key)}
            columns={cols}
            empty="No sales in this period."
          />
        </div>
        <div className="rp-card">
          <h3>Online or counter</h3>
          <Table
            rows={withId(data.channels, (channel) => channel.key)}
            columns={[{ ...cols[0], label: 'Where' }, ...cols.slice(1)]}
            empty="No sales in this period."
          />
        </div>
      </div>
      {data.counter_tenders.length > 0 && (
        <div className="rp-card">
          <h3>Money taken at the counter</h3>
          <p className="rp-sub">
            What was actually handed over, including each part of a split payment.
          </p>
          <Table
            rows={withId(data.counter_tenders, (counter_tender) => counter_tender.method)}
            columns={[
              { key: 'label', label: 'Method', primary: true },
              {
                key: 'amount',
                label: 'Taken',
                align: 'right',
                render: (item) => money(item.amount),
              },
            ]}
          />
        </div>
      )}
    </>
  );
}

export const paymentsCsv = (data) => ({
  head: ['Method', 'Orders', 'Sales', 'Share %', 'Average order'],
  rows: data.methods.map((method) => [
    method.label,
    method.orders,
    method.sales,
    method.share ?? '',
    method.average,
  ]),
});
