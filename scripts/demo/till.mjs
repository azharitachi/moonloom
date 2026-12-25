// Cashiers at the counter: shifts, cash / card / wallet / split payments, discounts within each cashier's limit, a coupon, held carts, refunds,
// and shifts closed exactly, short and over. Six cashiers, so each login shows something different.
import { MAIL, PASSWORDS, must, uid } from './lib.mjs';

export async function runTill({ client, ctx, R: report }) {
  report.heading('Cashiers and the till');
  if (!ctx.flags.pos) return report.skip('the Till add-on is off for this store');
  if (!ctx.flags.branches) return report.skip('Branches are off for this store');

  const cashier = async (number) => {
    const token = await client.login(`cashier${number}${MAIL}`, PASSWORDS.cashier);
    if (!token)
      throw new Error(
        `cashier${number} cannot sign in: import the workbook (Cashiers sheet) first`,
      );
    return client.as(token);
  };
  const lines = async (specs) =>
    Promise.all(
      specs.map(async ([name, size, color, qty = 1]) => ({
        variantId: (await ctx.variant(name, size, color)).id,
        qty,
      })),
    );
  const openShift = async (as, openingCash) => {
    const have = await as('GET', '/pos/shift');
    if (have.json?.shift) return have.json.shift;
    return must(await as('POST', '/pos/shift/open', { openingCash }), 'open shift').shift;
  };
  const sell = async (as, specs, extra = {}) =>
    must(
      await as('POST', '/pos/sales', {
        clientId: uid(),
        items: await lines(specs),
        payments: [{ method: 'cash', amount: 100000 }],
        ...extra,
      }),
      'sale',
    ).receipt;
  const refund = async (as, receipt, qty, method, reason) =>
    must(
      await as('POST', `/pos/sales/${receipt.id}/refund`, {
        items: [{ orderItemId: receipt.items[0].id, qty }],
        method,
        reason,
      }),
      'refund',
    );
  const close = async (as, diff, note) => {
    const sh = must(await as('GET', '/pos/shift'), 'shift').shift;
    return must(
      await as('POST', '/pos/shift/close', {
        countedCash: sh.expected_cash + diff,
        ...(note ? { note } : {}),
      }),
      'close shift',
    ).shift;
  };

  await report.step(
    'Ayesha (Gulberg, 10% limit, can refund): a busy morning, shift left open',
    async () => {
      const as = await cashier(1);
      await openShift(as, 5000);
      await sell(as, [['Cetirizine 10mg Tablets', null, null, 3], ['Cough Syrup 100ml']], {
        customer: { name: 'Walk-in regular', phone: '0300 7770001' },
      });
      await sell(as, [['Volt Wireless Earbuds']], {
        payments: [
          { method: 'card', amount: 1000 },
          { method: 'cash', amount: 100000 },
        ],
      });
      await sell(as, [['Premium Dates 1kg', null, null, 2]], {
        discount: { type: 'percent', value: 5 },
      });
      await sell(as, [['Classic Cotton Tee', 'M', 'Black', 2]], {
        payments: [
          { method: 'cash', amount: 1000 },
          { method: 'wallet', amount: 1980 },
        ],
      });
      await sell(as, [['Slim Denim Jeans', 'L', 'Blue']], {
        couponCode: 'FLAT200',
        payments: [
          { method: 'wallet', amount: 1000 },
          { method: 'cash', amount: 100000 },
        ],
      });
      const currentSell = await sell(as, [['Canvas Tote Bag', null, null, 2]]);
      await refund(as, currentSell, 1, 'cash', 'Strap came loose');
      must(
        await as('POST', '/pos/holds', {
          label: 'Customer fetching her purse',
          items: await lines([['Ceramic Dinner Set (16 pcs)']]),
        }),
        'hold',
      );
      return '6 sales, a refund and a held cart';
    },
  );

  await report.step(
    'Bilal (Gulberg, 5% limit, cannot refund): one sale, drawer counted exactly',
    async () => {
      const as = await cashier(2);
      await openShift(as, 2000);
      await sell(as, [['Non-stick Fry Pan 28cm']], { discount: { type: 'percent', value: 4 } });
      const currentClose = await close(as, 0);
      return `shift closed, expected Rs. ${currentClose.expected_cash}`;
    },
  );

  await report.step(
    'Sana (DHA): sales, then a drawer that is Rs. 100 short, with her note',
    async () => {
      const as = await cashier(3);
      await openShift(as, 3000);
      await sell(as, [['Vitamin C 1000mg (30 tablets)'], ['Hydrating Face Cream 50ml']], {
        payments: [{ method: 'card', amount: 2240 }],
      });
      await sell(as, [['Kito USB-C Cable 2m', null, null, 2]]);
      await sell(as, [['Hair Oil 250ml', '500ml']], { discount: { type: 'amount', value: 50 } });
      const currentClose = await close(
        as,
        -100,
        'Gave a customer the wrong change, will be careful.',
      );
      return `short by Rs. ${Math.abs(currentClose.counted_cash - currentClose.expected_cash)}`;
    },
  );

  await report.step(
    'Hamza (DHA, no discounts or refunds): a card sale, shift still open',
    async () => {
      const as = await cashier(4);
      await openShift(as, 1000);
      await sell(as, [['Steel Water Bottle', '1L', 'Red']], {
        payments: [{ method: 'card', amount: 2290 }],
      });
    },
  );

  await report.step(
    'Maryam (Johar Town, 15% limit): sales and a refund, drawer Rs. 50 over',
    async () => {
      const as = await cashier(5);
      await openShift(as, 4000);
      await sell(as, [['Honey Herbal Tea | شہد والی ہربل چائے', null, null, 2]]);
      const currentSell = await sell(as, [['Hair Oil 250ml', '250ml', null, 3]], {
        discount: { type: 'percent', value: 10 },
      });
      await refund(as, currentSell, 1, 'cash', 'Wrong size, changed for the 500ml');
      const currentClose = await close(as, 50, 'Customer left a tip in the drawer.');
      return `over by Rs. ${currentClose.counted_cash - currentClose.expected_cash}`;
    },
  );

  await report.step(
    'Usman (Johar Town): signs in to an empty counter, nothing sold yet',
    async () => {
      const as = await cashier(6);
      must(await as('GET', '/pos/me'), 'till');
    },
  );
}
