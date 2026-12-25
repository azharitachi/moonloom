import { formatNumber } from '../../../shared/lib/format.js';
import { pct } from '../../lib/reports.js';
import {
  Bars,
  Pill,
  Section,
  Table,
  Tile,
  day,
  hourName,
  money,
  num,
  withId,
} from './views/ReportParts.jsx';

const cap = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '');
function Note({ children }) {
  return <p className="rp-sub">{children}</p>;
}
function More({ shown, total }) {
  return total > shown ? (
    <Note>
      Showing {formatNumber(shown)} of {formatNumber(total)}. Narrow the dates or pick a branch to
      see the rest.
    </Note>
  ) : null;
}

// ---- when you sell: a week on one grid ------------------------------------------------------------------------------------
function When({ data }) {
  const { grid, by_day: days, by_hour: hours, best, totals } = data;
  const busy = hours.filter((hour) => hour.orders > 0).map((hour) => hour.hour);
  if (!totals.orders)
    return (
      <Section title="Nothing sold in this period">
        Try a longer period to see when your customers buy.
      </Section>
    );
  const from = Math.min(8, Math.max(0, Math.min(...busy) - 1));
  const to = Math.max(20, Math.min(23, Math.max(...busy) + 1));
  const shown = Array.from({ length: to - from + 1 }, (_, index) => from + index);
  const peak = Math.max(1, ...grid.map((item) => item.sales));
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Best day"
          value={best.day?.name || '—'}
          hint={best.day ? money(best.day.sales) : ''}
        />
        <Tile
          label="Best hour"
          value={best.hour ? hourName(best.hour.hour) : '—'}
          hint={best.hour ? money(best.hour.sales) : ''}
        />
        <Tile
          label="Busiest slot"
          value={
            best.slot ? `${days[best.slot.day].name.slice(0, 3)} ${hourName(best.slot.hour)}` : '—'
          }
          hint={best.slot ? `${num(best.slot.orders)} orders` : ''}
        />
        <Tile label="Orders counted" value={num(totals.orders)} hint={money(totals.sales)} />
      </div>
      <Section
        title="Sales through the week"
        hint="Darker means more sales. Hover or focus a square for the figures."
      >
        <div className="rp-heat-wrap">
          <table className="rp-heat" data-testid="rp-heat">
            <thead>
              <tr>
                <th />
                {shown.map((item) => (
                  <th key={item} scope="col">
                    {hourName(item)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((currentDay) => (
                <tr key={currentDay.day}>
                  <th scope="row">{currentDay.name.slice(0, 3)}</th>
                  {shown.map((item) => {
                    const entry = grid[currentDay.day * 24 + item];
                    const text = `${currentDay.name} ${hourName(item)}: ${num(entry.orders)} orders, ${money(entry.sales)}`;
                    return (
                      <td
                        key={item}
                        tabIndex={entry.orders ? 0 : -1}
                        title={text}
                        aria-label={text}
                        className={entry.orders ? 'on' : ''}
                        style={
                          entry.orders
                            ? { '--heat': Math.max(0.12, entry.sales / peak) }
                            : undefined
                        }
                      />
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <div className="rp-two">
        <Section title="By day of the week">
          <Bars rows={days} value={(item) => item.sales} label={(item) => item.name} />
        </Section>
        <Section title="By hour of the day">
          <Bars
            rows={hours.filter((hour) => hour.orders > 0)}
            value={(item) => item.sales}
            label={(item) => hourName(item.hour)}
          />
        </Section>
      </div>
    </>
  );
}
const whenCsv = (data) => ({
  head: ['Day', 'Hour', 'Orders', 'Sales'],
  rows: data.grid
    .filter((item) => item.orders)
    .map((item) => [data.by_day[item.day].name, hourName(item.hour), item.orders, item.sales]),
});

// ---- new and returning buyers ---------------------------------------------------------------------------------------------
function NewReturning({ data }) {
  const { totals } = data;
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Buyers"
          value={num(totals.customers)}
          hint={`${num(totals.new_customers)} new · ${num(totals.returning_customers)} returning`}
        />
        <Tile
          label="Came back"
          value={pct(totals.repeat_rate)}
          hint="of buyers had ordered before"
        />
        <Tile
          label="From returning buyers"
          value={money(totals.returning_sales)}
          hint={`${pct(totals.returning_share)} of sales`}
        />
        <Tile label="From new buyers" value={money(totals.new_sales)} />
      </div>
      <Section title="Sales by kind of buyer">
        <Bars
          rows={[
            { name: 'New buyers', v: totals.new_sales },
            { name: 'Returning buyers', v: totals.returning_sales },
          ]}
          value={(item) => item.v}
          label={(item) => item.name}
        />
      </Section>
      <Section title="Over time">
        <Table
          rows={withId(data.trend, (item) => item.key)}
          empty="No orders in this period."
          columns={[
            {
              key: 'key',
              label: data.group === 'day' ? 'Day' : data.group === 'week' ? 'Week of' : 'Month',
              primary: true,
            },
            { key: 'new_customers', label: 'New buyers', align: 'right' },
            { key: 'returning_customers', label: 'Returning', align: 'right' },
            {
              key: 'new_sales',
              label: 'New sales',
              align: 'right',
              render: (item) => money(item.new_sales),
            },
            {
              key: 'returning_sales',
              label: 'Returning sales',
              align: 'right',
              render: (item) => money(item.returning_sales),
            },
          ]}
        />
      </Section>
    </>
  );
}
const newReturningCsv = (data) => ({
  head: ['Period', 'New buyers', 'Returning buyers', 'New sales', 'Returning sales'],
  rows: data.trend.map((item) => [
    item.key,
    item.new_customers,
    item.returning_customers,
    item.new_sales,
    item.returning_sales,
  ]),
});

// ---- write-offs -----------------------------------------------------------------------------------------------------------
function Writeoffs({ data }) {
  const { totals } = data;
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Written off"
          value={money(totals.value)}
          hint={`${num(totals.units)} units in ${num(totals.count)} write-offs`}
        />
        <Tile label="Paid by the shop" value={money(totals.store_value)} />
        <Tile label="Supplier pays" value={money(totals.supplier_value)} />
        <Tile
          label="Waiting for approval"
          value={num(totals.pending_count)}
          hint={totals.pending_count ? money(totals.pending_value) : 'Nothing waiting'}
        />
      </div>
      {totals.count > 0 && (
        <div className="rp-two">
          <Section title="Why stock was lost">
            <Bars rows={data.by_reason} value={(item) => item.value} label={(item) => item.label} />
          </Section>
          <Section title="Where it happened">
            <Bars rows={data.by_place} value={(item) => item.value} label={(item) => item.label} />
          </Section>
        </div>
      )}
      {data.top_items.length > 0 && (
        <Section title="Items lost most" hint="By value, approved write-offs only.">
          <Bars rows={data.top_items} value={(item) => item.value} label={(item) => item.label} />
        </Section>
      )}
      <Section title="Every write-off">
        <Table
          rows={withId(data.rows)}
          empty="No write-offs in this period."
          columns={[
            { key: 'number', label: 'No.', primary: true },
            { key: 'at', label: 'When', render: (item) => day(item.at) },
            { key: 'item', label: 'Item' },
            { key: 'place', label: 'Place' },
            { key: 'reason', label: 'Reason' },
            { key: 'qty', label: 'Units', align: 'right' },
            { key: 'value', label: 'Value', align: 'right', render: (item) => money(item.value) },
            {
              key: 'status',
              label: 'Status',
              render: (item) => (
                <Pill
                  status={
                    item.status === 'approved'
                      ? 'delivered'
                      : item.status === 'rejected'
                        ? 'cancelled'
                        : 'pending'
                  }
                  label={cap(item.status)}
                />
              ),
            },
          ]}
        />
        <More shown={data.rows.length} total={data.total} />
      </Section>
    </>
  );
}
const writeoffsCsv = (data) => ({
  head: [
    'Number',
    'When',
    'Item',
    'Place',
    'Reason',
    'Units',
    'Value',
    'Who bears it',
    'Status',
    'By',
  ],
  rows: data.rows.map((row) => [
    row.number,
    row.at,
    row.item,
    row.place,
    row.reason,
    row.qty,
    row.value,
    row.bearer,
    row.status,
    row.by,
  ]),
});

// ---- transfers ------------------------------------------------------------------------------------------------------------
function Transfers({ data }) {
  const { totals } = data;
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Transfers"
          value={num(totals.count)}
          hint={`${num(totals.open)} still on the way`}
        />
        <Tile
          label="Received"
          value={num(totals.received)}
          hint={`${num(totals.units_received)} units`}
        />
        <Tile
          label="Average time to arrive"
          value={totals.avg_days === null ? '—' : `${totals.avg_days} days`}
        />
        <Tile
          label="Short deliveries"
          value={num(totals.short_count)}
          hint={
            totals.short_count ? `${num(totals.short_units)} units missing` : 'Everything arrived'
          }
        />
      </div>
      {data.by_status.length > 0 && (
        <div className="rp-two">
          <Section title="Where they stand">
            <Bars
              rows={data.by_status}
              value={(item) => item.count}
              label={(item) => cap(item.status)}
              fmt={num}
            />
          </Section>
          <Section title="Busiest routes">
            <Bars
              rows={data.routes}
              value={(item) => item.count}
              label={(range) => `${range.from} → ${range.to}`}
              fmt={num}
            />
          </Section>
        </div>
      )}
      <Section title="Every transfer">
        <Table
          rows={withId(data.rows)}
          empty="No transfers in this period."
          columns={[
            { key: 'number', label: 'No.', primary: true },
            { key: 'at', label: 'Asked', render: (item) => day(item.at) },
            { key: 'from', label: 'From' },
            { key: 'to', label: 'To' },
            { key: 'asked', label: 'Units asked', align: 'right' },
            { key: 'received', label: 'Received', align: 'right' },
            {
              key: 'short',
              label: 'Missing',
              align: 'right',
              render: (item) => (item.short ? item.short : ''),
            },
            {
              key: 'status',
              label: 'Status',
              render: (item) => <span className="rp-pill rp-pill-info">{cap(item.status)}</span>,
            },
          ]}
        />
        <More shown={data.rows.length} total={data.total} />
      </Section>
    </>
  );
}
const transfersCsv = (data) => ({
  head: [
    'Number',
    'Asked on',
    'From',
    'To',
    'Units asked',
    'Units received',
    'Missing',
    'Status',
    'Asked by',
  ],
  rows: data.rows.map((row) => [
    row.number,
    row.at,
    row.from,
    row.to,
    row.asked,
    row.received,
    row.short,
    row.status,
    row.by,
  ]),
});

// ---- cash drawer ----------------------------------------------------------------------------------------------------------
function Gap({ v: value }) {
  return value === null ? (
    <span className="muted">Open</span>
  ) : value === 0 ? (
    <span>Exact</span>
  ) : (
    <b className={value < 0 ? 'rp-down' : 'rp-up'}>
      {value > 0 ? '+' : '−'}
      {money(Math.abs(value))}
    </b>
  );
}
function Shifts({ data }) {
  const { totals } = data;
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Shifts"
          value={num(totals.shifts)}
          hint={`${num(totals.closed)} closed · ${num(totals.open)} open`}
        />
        <Tile
          label="Counted exactly"
          value={num(totals.exact)}
          hint={totals.closed ? `of ${num(totals.closed)} closed` : ''}
        />
        <Tile label="Cash short" value={money(totals.short)} />
        <Tile
          label="Cash over"
          value={money(totals.over)}
          hint={`Net ${totals.net < 0 ? '−' : ''}${money(Math.abs(totals.net))}`}
        />
      </div>
      {data.by_cashier.length > 0 && (
        <Section title="By cashier" hint="Most cash short first.">
          <Table
            rows={withId(data.by_cashier, (item) => item.cashier)}
            columns={[
              { key: 'cashier', label: 'Cashier', primary: true },
              { key: 'shifts', label: 'Shifts', align: 'right' },
              { key: 'exact', label: 'Exact', align: 'right' },
              { key: 'short', label: 'Short', align: 'right', render: (item) => money(item.short) },
              { key: 'over', label: 'Over', align: 'right', render: (item) => money(item.over) },
              { key: 'net', label: 'Net', align: 'right', render: (item) => <Gap v={item.net} /> },
            ]}
          />
        </Section>
      )}
      <Section title="Every shift">
        <Table
          rows={withId(data.rows)}
          empty="No shifts in this period."
          columns={[
            { key: 'cashier', label: 'Cashier', primary: true },
            { key: 'branch', label: 'Branch' },
            { key: 'opened_at', label: 'Opened', render: (item) => day(item.opened_at) },
            {
              key: 'expected',
              label: 'Expected',
              align: 'right',
              render: (item) => (item.expected === null ? '' : money(item.expected)),
            },
            {
              key: 'counted',
              label: 'Counted',
              align: 'right',
              render: (item) => (item.counted === null ? '' : money(item.counted)),
            },
            {
              key: 'variance',
              label: 'Difference',
              align: 'right',
              render: (item) => <Gap v={item.variance} />,
            },
            { key: 'note', label: 'Note' },
          ]}
        />
        <More shown={data.rows.length} total={data.total} />
      </Section>
    </>
  );
}
const shiftsCsv = (data) => ({
  head: ['Cashier', 'Branch', 'Opened', 'Closed', 'Expected', 'Counted', 'Difference', 'Note'],
  rows: data.rows.map((row) => [
    row.cashier,
    row.branch,
    row.opened_at,
    row.closed_at || '',
    row.expected ?? '',
    row.counted ?? '',
    row.variance ?? '',
    row.note,
  ]),
});

// ---- expiry risk ----------------------------------------------------------------------------------------------------------
const when = (days) =>
  days < 0
    ? `Expired ${-days} day${days === -1 ? '' : 's'} ago`
    : days === 0
      ? 'Expires today'
      : `In ${days} day${days === 1 ? '' : 's'}`;
function Expiry({ data }) {
  const { totals } = data;
  const byValue = data.bands.some((band) => band.value > 0);
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="At risk in 30 days"
          value={money(totals.at_risk_value)}
          hint={`${num(totals.at_risk_units)} units, expired included`}
        />
        <Tile
          label="Already expired"
          value={num(totals.expired_units)}
          hint="units still on the shelf"
        />
        <Tile
          label="No expiry date"
          value={num(totals.undated_batches)}
          hint="batches, not counted here"
        />
        {totals.missing_cost > 0 && (
          <Tile
            label="Cost unknown"
            value={num(totals.missing_cost)}
            hint="batches left out of the value"
          />
        )}
      </div>
      <Section
        title="How soon stock runs out of date"
        hint={byValue ? 'Worth at cost.' : 'Counted in units, as no cost is recorded.'}
      >
        <Bars
          rows={data.bands}
          value={(item) => (byValue ? item.value : item.units)}
          label={(item) => item.label}
          fmt={byValue ? money : num}
        />
      </Section>
      <Section title="Batches to act on" hint="Expired or due within 90 days, soonest first.">
        <Table
          rows={withId(data.rows)}
          empty="Nothing expires in the next 90 days."
          columns={[
            { key: 'item', label: 'Item', primary: true },
            { key: 'place', label: 'Where' },
            { key: 'batch', label: 'Batch' },
            { key: 'expiry', label: 'Expiry date' },
            {
              key: 'days',
              label: 'When',
              sort: (item) => item.days,
              render: (item) => (
                <span className={item.days < 0 ? 'rp-down' : ''}>{when(item.days)}</span>
              ),
            },
            { key: 'qty', label: 'Units', align: 'right' },
            {
              key: 'value',
              label: 'Value',
              align: 'right',
              render: (item) => (item.value === null ? '—' : money(item.value)),
            },
          ]}
        />
        <More shown={data.rows.length} total={data.total} />
      </Section>
    </>
  );
}
const expiryCsv = (data) => ({
  head: ['Item', 'Place', 'Batch', 'Expiry date', 'Days left', 'Units', 'Value'],
  rows: data.rows.map((row) => [
    row.item,
    row.place,
    row.batch,
    row.expiry,
    row.days,
    row.qty,
    row.value ?? '',
  ]),
});

export const MORE_VIEWS = {
  when: [When, whenCsv],
  newreturning: [NewReturning, newReturningCsv],
  writeoffs: [Writeoffs, writeoffsCsv],
  transfers: [Transfers, transfersCsv],
  shifts: [Shifts, shiftsCsv],
  expiry: [Expiry, expiryCsv],
};
