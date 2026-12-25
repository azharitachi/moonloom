// Shoppers browsing: groups of products that visitors look at together, so "People who viewed this also viewed" has a row on
// the product pages of the demo store. Similar products needs no activity: the workbook makes families of alike products.
const GROUPS = [
  [
    'Classic Cotton Tee',
    'Slim Denim Jeans',
    'Winter Puffer Jacket',
    'Canvas Tote Bag',
    'Everyday Sneakers',
  ],
  [
    'Volt Wireless Earbuds',
    'Kito Power Bank 20000',
    'Kito USB-C Cable 2m',
    'Volt Smart Plug (2 pack)',
  ],
  [
    'Steel Water Bottle',
    'Ceramic Dinner Set (16 pcs)',
    'Non-stick Fry Pan 28cm',
    'Steel Lunch Box',
  ],
  ['Hydrating Face Cream 50ml', 'Sunscreen SPF 50 100ml', 'Hair Oil 250ml'],
  ['Cough Syrup 100ml', 'Vitamin C 1000mg (30 tablets)', 'Cetirizine 10mg Tablets'],
];
export async function runBrowsing({ client, ctx, R: report }) {
  report.heading('Browsing: people who viewed this also viewed');
  await report.step('60 visitors open groups of products together', async () => {
    const slugs = new Map();
    for (const group of GROUPS)
      for (const name of group) {
        try {
          slugs.set(name, (await ctx.product(name)).slug);
        } catch {
          /* a product the store does not have is skipped */
        }
      }
    let views = 0;
    for (let index = 0; index < 60; index++) {
      const group = GROUPS[index % GROUPS.length].filter((item) => slugs.has(item));
      const id = `demobrowse${String(index).padStart(4, '0')}${Date.now().toString(36)}`;
      for (const [key, name] of group.entries()) {
        if ((index + key) % 4 === 3) continue;
        const response = await client.call('POST', `/products/${slugs.get(name)}/view`, {
          visitor: id,
        });
        if (response.ok) views++;
      }
    }
    if (!views) throw new Error('no product views were saved');
    return `${views} views`;
  });
}
