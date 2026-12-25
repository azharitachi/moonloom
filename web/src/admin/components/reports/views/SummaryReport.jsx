// The overall sales summary report. Draws the report, and builds the table for "Save as CSV".
import { useState } from 'react';
import Callout from '../../../../shared/components/ui/Callout.jsx';
import { delta } from '../../../lib/reports.js';
import ReportChart, { METRICS, labelFor } from '../ReportChart.jsx';
import { Bars, Pill, Section, Table, Tile, hourName, money, num, withId } from './ReportParts.jsx';

// ---- each report: View draws it, csv gives the table for "Save as CSV" ---------------------------------------------------------
export function Summary({ data }) {
  const [metric, setMetric] = useState('sales');
  const { kpis } = data;
  const currentKpis = data.previous?.kpis;
  const callback = (key) => (currentKpis ? delta(kpis[key], currentKpis[key]) : undefined);
  const hours = data.busy_hours || [];
  const topH = Math.max(1, ...hours);
  const peak = hours.indexOf(Math.max(...hours, 0));
  const bestDay = data.trend.reduce(
    (accumulator, item) => (!accumulator || item.net > accumulator.net ? item : accumulator),
    null,
  );
  const top = data.top_products[0];
  const facts = [
    bestDay &&
      bestDay.net > 0 && [
        `Best ${data.group === 'month' ? 'month' : data.group === 'week' ? 'week' : 'day'}`,
        labelFor(bestDay.key, data.group, true),
        `${money(bestDay.net)} net`,
      ],
    top && ['Best seller', top.name, money(top.revenue)],
    hours.some(Boolean) && [
      'Busiest hour',
      `${hourName(peak)} – ${hourName((peak + 1) % 24)}`,
      `${num(hours[peak])} order${hours[peak] === 1 ? '' : 's'}`,
    ],
    kpis.orders > 0 && [
      'Delivered',
      `${num(data.statuses.delivered?.orders ?? 0)} of ${num(kpis.orders)} orders`,
      `${Math.round(((data.statuses.delivered?.orders ?? 0) / kpis.orders) * 100)}% reached the customer`,
    ],
  ].filter(Boolean);
  return (
    <>
      <div className="rp-tiles" data-testid="rp-kpis">
        <Tile
          hero
          label="Net sales"
          value={money(kpis.net)}
          hint={`${money(kpis.sales)} sold, ${money(kpis.refunds)} paid back`}
          change={callback('net')}
          spark={data.trend.map((item) => item.net)}
        />
        <Tile
          label="Orders"
          value={num(kpis.orders)}
          hint={`${num(kpis.units)} items`}
          change={callback('orders')}
        />
        <Tile
          label="Average order"
          value={money(kpis.average_order)}
          change={callback('average_order')}
        />
        <Tile label="Customers" value={num(kpis.customers)} />
        <Tile label="Discounts given" value={money(kpis.discounts)} />
        <Tile label="Delivery charged" value={money(kpis.shipping)} />
        {kpis.tax > 0 && <Tile label="Sales tax" value={money(kpis.tax)} />}
        <Tile
          label="Profit"
          value={money(kpis.profit.amount)}
          hint={
            kpis.profit.margin === null
              ? 'Add purchase prices to see profit'
              : `${kpis.profit.margin}% margin, before refunds`
          }
        />
      </div>
      {facts.length > 0 && (
        <ul className="rp-facts" aria-label="Highlights">
          {facts.map(([label, main, sub]) => (
            <li key={label}>
              <span>{label}</span>
              <b title={main}>{main}</b>
              <small>{sub}</small>
            </li>
          ))}
        </ul>
      )}
      {kpis.profit.ordersMissingCost > 0 && (
        <Callout tone="info" title="Some orders are left out of profit">
          {kpis.profit.ordersMissingCost} order
          {kpis.profit.ordersMissingCost === 1 ? ' has' : 's have'} an item with no purchase price.
          Add it to the product to include them.
        </Callout>
      )}
      <Section
        title="Sales over time"
        hint="Hover a bar, or use the arrow keys, to read it."
        action={
          <div className="rp-seg" role="group" aria-label="Show">
            {METRICS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={metric === id ? 'on' : ''}
                aria-pressed={metric === id}
                onClick={() => setMetric(id)}
              >
                {label}
              </button>
            ))}
          </div>
        }
      >
        <ReportChart data={data.trend} group={data.group} field={metric} title="Sales over time" />
      </Section>
      <div className="rp-two">
        <Section title="Best sellers" hint="By sales in this period">
          {data.top_products.length ? (
            <Bars
              rows={data.top_products}
              value={(item) => item.revenue}
              label={(item) => item.name}
            />
          ) : (
            <p className="muted">Nothing sold in this period.</p>
          )}
        </Section>
        <Section title="Orders by status" hint="How the orders in this period ended up">
          <Table
            rows={withId(
              Object.entries(data.statuses).map(([status, value]) => ({
                id: status,
                status,
                ...value,
              })),
            )}
            columns={[
              {
                key: 'status',
                label: 'Status',
                primary: true,
                render: (item) => <Pill status={item.status} />,
              },
              { key: 'orders', label: 'Orders', align: 'right' },
              { key: 'total', label: 'Value', align: 'right', render: (item) => money(item.total) },
            ]}
          />
        </Section>
      </div>
      <Section
        title="Busy hours"
        hint={
          hours.some(Boolean) ? `Most orders come in around ${hourName(peak)}.` : 'No orders yet.'
        }
      >
        <div className="rp-hours" role="img" aria-label="Orders by hour of the day">
          {hours.map((hour, index) => (
            <i
              key={index}
              className={index === peak && hour > 0 ? 'peak' : ''}
              style={{ height: `${(hour / topH) * 100}%` }}
              title={`${hourName(index)}: ${hour} order${hour === 1 ? '' : 's'}`}
            />
          ))}
        </div>
        <div className="rp-hours-labels">
          <span>12 am</span>
          <span>6 am</span>
          <span>12 pm</span>
          <span>6 pm</span>
          <span>11 pm</span>
        </div>
      </Section>
      {currentKpis && (
        <p className="rp-sub">
          Compared with {data.previous.from} to {data.previous.to}.
        </p>
      )}
    </>
  );
}

export const summaryCsv = (data) => ({
  head: [
    data.group === 'month' ? 'Month' : data.group === 'week' ? 'Week starting' : 'Day',
    'Orders',
    'Sales',
    'Refunds',
    'Net',
  ],
  rows: data.trend.map((item) => [item.key, item.orders, item.sales, item.refunds, item.net]),
});
