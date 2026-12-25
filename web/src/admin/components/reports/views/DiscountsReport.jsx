// The discounts report. Draws the report, and builds the table for "Save as CSV".
import { pct } from '../../../lib/reports.js';
import { Table, Tile, money, num, withId } from './ReportParts.jsx';

export function Discounts({ data }) {
  const { totals } = data;
  return (
    <>
      <div className="rp-tiles">
        <Tile
          hero
          label="Taken off orders"
          value={money(totals.order_discounts)}
          hint="Codes, bundles and counter discounts"
        />
        <Tile
          label="Price cuts"
          value={money(totals.price_cuts)}
          hint="Sale prices on single items"
        />
        <Tile
          label="Orders with a discount"
          value={num(totals.orders_with_discount)}
          hint={`${pct(totals.share_of_orders)} of ${num(totals.orders)} orders`}
        />
      </div>
      <div className="rp-two">
        <div className="rp-card">
          <h3>Codes used</h3>
          <Table
            rows={withId(data.coupons, (coupon) => coupon.code)}
            empty="No codes were used."
            columns={[
              { key: 'code', label: 'Code', primary: true },
              { key: 'orders', label: 'Orders', align: 'right' },
              {
                key: 'discount',
                label: 'Taken off',
                align: 'right',
                render: (item) => money(item.discount),
              },
              { key: 'sales', label: 'Sales', align: 'right', render: (item) => money(item.sales) },
            ]}
          />
        </div>
        <div className="rp-card">
          <h3>Promotions applied</h3>
          <Table
            rows={withId(data.promotions, (promotion) => promotion.name)}
            empty="No promotions were applied."
            columns={[
              { key: 'name', label: 'Promotion', primary: true },
              { key: 'orders', label: 'Orders', align: 'right' },
              {
                key: 'discount',
                label: 'Taken off',
                align: 'right',
                render: (item) => money(item.discount),
              },
            ]}
          />
        </div>
      </div>
    </>
  );
}

export const discountsCsv = (data) => ({
  head: ['Type', 'Name', 'Orders', 'Taken off'],
  rows: [
    ...data.coupons.map((coupon) => ['Code', coupon.code, coupon.orders, coupon.discount]),
    ...data.promotions.map((promotion) => [
      'Promotion',
      promotion.name,
      promotion.orders,
      promotion.discount,
    ]),
  ],
});
