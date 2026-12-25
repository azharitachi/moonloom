// A stand-in for a Shopify store, for tests: answers the Admin GraphQL calls the connector makes, in Shopify's shapes,
// and serves a few product pictures. Not Shopify: it only understands the questions our connector asks.
import { createServer } from 'node:http';

const PNG = Buffer.concat([
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ),
  Buffer.alloc(300),
]);
export const TOKEN = 'shpat_test_token';

function makeCatalogue(base) {
  const variant = (id, sku, price, qty, opts, extra = {}) => ({
    id: `gid://shopify/ProductVariant/${id}`,
    sku,
    barcode: extra.barcode || null,
    price: String(price),
    compareAtPrice: extra.compare || null,
    inventoryQuantity: qty,
    selectedOptions: opts,
    inventoryItem: { unitCost: extra.cost ? { amount: String(extra.cost) } : null },
  });
  const img = (number) => ({
    mediaContentType: 'IMAGE',
    image: { url: `${base}/img/${number}.png` },
  });
  const products = [
    {
      id: 'gid://shopify/Product/1',
      title: 'Linen Kurta',
      handle: 'linen-kurta',
      descriptionHtml: '<p>Soft <b>linen</b> kurta.</p><p>Machine washable.</p>',
      status: 'ACTIVE',
      productType: 'Kurtas',
      vendor: 'Loom',
      tags: ['summer'],
      options: [
        { name: 'Size', values: ['M', 'L'] },
        { name: 'Colour', values: ['White', 'Blue'] },
      ],
      media: { nodes: [img(1), img(2), { mediaContentType: 'VIDEO' }] },
      collections: {
        nodes: [
          { title: 'Home page', handle: 'frontpage', image: null },
          { title: 'Summer Kurtas', handle: 'summer-kurtas', image: { url: `${base}/img/c1.png` } },
        ],
      },
      variants: {
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [
          variant(
            11,
            'KUR-M-W',
            3500,
            5,
            [
              { name: 'Size', value: 'M' },
              { name: 'Colour', value: 'White' },
            ],
            { compare: '4200', cost: 2000 },
          ),
          variant(12, 'KUR-L-W', 3500, 0, [
            { name: 'Size', value: 'L' },
            { name: 'Colour', value: 'White' },
          ]),
          variant(13, 'KUR-M-B', 3800, 2, [
            { name: 'Size', value: 'M' },
            { name: 'Colour', value: 'Blue' },
          ]),
        ],
      },
    },
    {
      id: 'gid://shopify/Product/2',
      title: 'Leather Wallet',
      handle: 'leather-wallet',
      descriptionHtml: 'Hand stitched.',
      status: 'ACTIVE',
      productType: 'Accessories',
      vendor: 'Loom',
      tags: [],
      options: [{ name: 'Title', values: ['Default Title'] }],
      media: { nodes: [img(3)] },
      collections: { nodes: [] },
      variants: {
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [
          variant(21, 'WAL-1', 1800, 9, [{ name: 'Title', value: 'Default Title' }], {
            barcode: '6291041500213',
          }),
        ],
      },
    },
    {
      id: 'gid://shopify/Product/3',
      title: 'Winter Shawl',
      handle: 'winter-shawl',
      descriptionHtml: '',
      status: 'DRAFT',
      productType: '',
      vendor: '',
      tags: [],
      options: [
        { name: 'Material', values: ['Wool'] },
        { name: 'Pattern', values: ['Plain', 'Check'] },
      ],
      media: { nodes: [] },
      collections: { nodes: [{ title: 'Summer Kurtas', handle: 'summer-kurtas', image: null }] },
      variants: {
        pageInfo: { hasNextPage: true, endCursor: 'v-more' },
        nodes: [
          variant(31, 'SHW-P', 2500, 4, [
            { name: 'Material', value: 'Wool' },
            { name: 'Pattern', value: 'Plain' },
          ]),
        ],
      },
      moreVariants: [
        variant(32, 'SHW-C', 2600, 3, [
          { name: 'Material', value: 'Wool' },
          { name: 'Pattern', value: 'Check' },
        ]),
      ],
    },
  ];
  const money = (value) => ({ shopMoney: { amount: String(value) } });
  const addr = {
    name: 'Hira Anwar',
    address1: '12 Garden Town',
    address2: 'Block B',
    city: 'Lahore',
    phone: '+92 300 5551234',
  };
  const line = (title, sku, qty, price, opts, vt = '') => ({
    title,
    variantTitle: vt,
    sku,
    quantity: qty,
    originalUnitPriceSet: money(price),
    discountedUnitPriceSet: money(price),
    variant: { selectedOptions: opts },
  });
  const orders = [
    {
      id: 'gid://shopify/Order/1',
      name: '#1001',
      createdAt: '2026-09-02T10:00:00Z',
      cancelledAt: null,
      email: 'Hira@example.com',
      phone: null,
      note: 'Please call',
      currencyCode: 'PKR',
      displayFinancialStatus: 'PENDING',
      displayFulfillmentStatus: 'FULFILLED',
      paymentGatewayNames: ['Cash on Delivery (COD)'],
      discountCodes: ['WELCOME10'],
      subtotalPriceSet: money(7000),
      totalShippingPriceSet: money(250),
      totalDiscountsSet: money(700),
      totalPriceSet: money(6550),
      customer: { firstName: 'Hira', lastName: 'Anwar', email: 'hira@example.com', phone: null },
      shippingAddress: addr,
      billingAddress: null,
      fulfillments: [
        { trackingInfo: [{ company: 'TCS', number: 'TCS777', url: 'https://tcs.example/777' }] },
      ],
      lineItems: {
        nodes: [
          line(
            'Linen Kurta',
            'KUR-M-W',
            2,
            3500,
            [
              { name: 'Size', value: 'M' },
              { name: 'Colour', value: 'White' },
            ],
            'M / White',
          ),
        ],
      },
    },
    {
      id: 'gid://shopify/Order/2',
      name: '#1002',
      createdAt: '2026-10-11T08:30:00Z',
      cancelledAt: null,
      email: 'omar@example.com',
      phone: '03215550000',
      note: null,
      currencyCode: 'PKR',
      displayFinancialStatus: 'PAID',
      displayFulfillmentStatus: 'UNFULFILLED',
      paymentGatewayNames: ['Bank Deposit'],
      discountCodes: [],
      subtotalPriceSet: money(1800),
      totalShippingPriceSet: money(200),
      totalDiscountsSet: money(0),
      totalPriceSet: money(2000),
      customer: { firstName: 'Omar', lastName: 'Sheikh', email: 'omar@example.com', phone: null },
      shippingAddress: {
        name: 'Omar Sheikh',
        address1: '5 Clifton',
        address2: null,
        city: 'Karachi',
        phone: null,
      },
      billingAddress: null,
      fulfillments: [],
      lineItems: {
        nodes: [
          line('Leather Wallet', 'WAL-1', 1, 1800, [], 'Default Title'),
          line('Old Discontinued Thing', 'GONE-1', 1, 0, []),
        ],
      },
    },
    {
      id: 'gid://shopify/Order/3',
      name: '#1003',
      createdAt: '2026-11-01T12:00:00Z',
      cancelledAt: '2026-11-02T09:00:00Z',
      email: 'sana@example.com',
      phone: null,
      note: null,
      currencyCode: 'PKR',
      displayFinancialStatus: 'VOIDED',
      displayFulfillmentStatus: 'UNFULFILLED',
      paymentGatewayNames: [],
      discountCodes: [],
      subtotalPriceSet: money(2500),
      totalShippingPriceSet: money(0),
      totalDiscountsSet: money(0),
      totalPriceSet: money(2500),
      customer: null,
      shippingAddress: {
        name: 'Sana Ali',
        address1: '9 DHA',
        address2: null,
        city: 'Lahore',
        phone: '0300 1112233',
      },
      billingAddress: null,
      fulfillments: [],
      lineItems: {
        nodes: [
          line('Winter Shawl', 'SHW-P', 1, 2500, [
            { name: 'Material', value: 'Wool' },
            { name: 'Pattern', value: 'Plain' },
          ]),
        ],
      },
    },
  ];
  return { products, orders };
}

// scopes: which access scopes the pretend app has
export function startFakeShopify({
  port = 0,
  scopes = ['read_products', 'read_orders', 'read_all_orders'],
  currency = 'PKR',
  pageSize = 2,
} = {}) {
  let base = '';
  const calls = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/img/')) {
      res.writeHead(200, { 'content-type': 'image/png' });
      return res.end(PNG);
    }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const reply = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (!/\/admin\/api\/[\d-]+\/graphql\.json$/.test(url.pathname)) return reply(404, {});
    if (req.headers['x-shopify-access-token'] !== TOKEN)
      return reply(401, { errors: 'Invalid API key or access token' });
    const { query, variables = {} } = JSON.parse(raw || '{}');
    calls.push(query.replace(/\s+/g, ' ').slice(0, 60));
    const cat = makeCatalogue(base);
    const page = (list, key) => {
      const start = variables.after ? Number(String(variables.after).replace(`${key}-`, '')) : 0;
      const min = Math.min(variables.n || pageSize, pageSize);
      const nodes = list.slice(start, start + min);
      const end = start + nodes.length;
      return { pageInfo: { hasNextPage: end < list.length, endCursor: `${key}-${end}` }, nodes };
    };
    if (/\bshop\s*\{/.test(query))
      return reply(200, {
        data: {
          shop: {
            name: 'Loom & Co',
            myshopifyDomain: 'loom-co.myshopify.com',
            currencyCode: currency,
          },
          currentAppInstallation: { accessScopes: scopes.map((handle) => ({ handle })) },
          productsCount: { count: cat.products.length },
          ordersCount: { count: cat.orders.length },
        },
      });
    if (/product\(id:/.test(query)) {
      const item = cat.products.find((product) => product.id === variables.id);
      return reply(200, {
        data: {
          product: {
            variants: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: item?.moreVariants || [],
            },
          },
        },
      });
    }
    if (/products\(first/.test(query))
      return reply(200, { data: { products: page(cat.products, 'p') } });
    if (/orders\(first/.test(query)) {
      if (!scopes.some((scope) => scope.includes('orders')))
        return reply(200, { errors: [{ message: 'Access denied for orders field.' }] });
      return reply(200, { data: { orders: page(cat.orders, 'o') } });
    }
    return reply(200, { errors: [{ message: 'unknown query' }] });
  });
  return new Promise((resolve) =>
    server.listen(port, '127.0.0.1', () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve({
        base,
        calls,
        close: () => new Promise((currentResolve) => server.close(currentResolve)),
      });
    }),
  );
}
