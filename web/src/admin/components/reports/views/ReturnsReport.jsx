// The returns and refunds report. Draws the report, and builds the table for "Save as CSV".
import { pct } from '../../../lib/reports.js';
import { Table, Tile, day, money, num, withId } from './ReportParts.jsx';

export function Returns({ data }) {
  const { totals } = data;
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Paid back"
          value={money(totals.refunded)}
          hint={`${num(totals.refunds_count)} refund${totals.refunds_count === 1 ? '' : 's'}`}
        />
        <Tile label="Counter refunds" value={money(totals.counter_refunds)} />
        <Tile label="Online returns" value={money(totals.online_refunds)} />
        <Tile label="Refund rate" value={pct(totals.refund_rate)} hint="of sales in the period" />
        <Tile label="Return requests" value={num(totals.requests)} />
      </div>
      <div className="rp-card">
        <h3>Refunds paid</h3>
        <Table
          rows={withId(data.refunds)}
          empty="No refunds were paid in this period."
          columns={[
            { key: 'at', label: 'Date', primary: true, render: (item) => day(item.at) },
            { key: 'order_number', label: 'Order' },
            {
              key: 'kind',
              label: 'Where',
              render: (item) => (item.kind === 'counter' ? 'Counter' : 'Online return'),
            },
            {
              key: 'amount',
              label: 'Amount',
              align: 'right',
              render: (item) => money(item.amount),
            },
            { key: 'method', label: 'Paid by', render: (item) => item.method || '—' },
            { key: 'by', label: 'By', render: (item) => item.by || '—' },
            { key: 'reason', label: 'Reason', render: (item) => item.reason || '—' },
          ]}
        />
      </div>
      <div className="rp-two">
        <div className="rp-card">
          <h3>Why people return</h3>
          <Table
            rows={withId(data.reasons, (reason) => reason.reason)}
            empty="No return requests."
            columns={[
              { key: 'reason', label: 'Reason', primary: true },
              { key: 'count', label: 'Requests', align: 'right' },
            ]}
          />
        </div>
        <div className="rp-card">
          <h3>Return requests</h3>
          <Table
            rows={withId(data.requests)}
            empty="No return requests."
            columns={[
              { key: 'order_number', label: 'Order', primary: true },
              { key: 'status', label: 'Status' },
              {
                key: 'refund',
                label: 'Refund',
                align: 'right',
                render: (item) => (item.refund ? money(item.refund) : '—'),
              },
            ]}
          />
        </div>
      </div>
    </>
  );
}

export const returnsCsv = (data) => ({
  head: ['Date', 'Order', 'Where', 'Amount', 'Paid by', 'By', 'Reason'],
  rows: data.refunds.map((refund) => [
    refund.at,
    refund.order_number,
    refund.kind === 'counter' ? 'Counter' : 'Online return',
    refund.amount,
    refund.method,
    refund.by,
    refund.reason,
  ]),
});
