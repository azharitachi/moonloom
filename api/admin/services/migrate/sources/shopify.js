// Shopify as a source: reads the store through the Admin GraphQL API with a custom-app access token, one page at a time,
// and hands back records in the shape every source uses (see ../index.js). Nothing here writes to our database.
//
// Verified against Shopify's documentation: the endpoint https://{store}.myshopify.com/admin/api/{version}/graphql.json, the
// X-Shopify-Access-Token header, cost-based rate limits, and that orders older than 60 days need the read_all_orders scope.
// The field names below are the documented Product, ProductVariant, Order and Customer fields. A live store has not been
// tried from here: the tests run the same code against a stand-in server that answers in Shopify's shapes.
import { badRequest } from '../../../../shared/lib/http.js';

const API_VERSION = '2026-07';
const DOMAIN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

export class SourceError extends Error {}

// "https://My-Shop.myshopify.com/admin" -> "my-shop.myshopify.com". Only real Shopify addresses are accepted, so the store
// address can never point this server at some other website.
export function cleanDomain(domain) {
  let text = String(domain || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[/?#].*$/, '');
  if (text && !text.includes('.')) text = `${text}.myshopify.com`;
  if (!DOMAIN.test(text))
    throw badRequest('Enter the store address as shown in Shopify, like my-shop.myshopify.com');
  return text;
}

function creds(item, env = {}) {
  const token = String(item?.token || '').trim();
  if (!token) throw badRequest('Paste the Admin API access token from your Shopify custom app.');
  // tests point the connector at a stand-in server; a real store always goes to Shopify itself
  const base = env.SHOPIFY_API_BASE
    ? env.SHOPIFY_API_BASE.replace(/\/$/, '')
    : `https://${cleanDomain(item?.domain)}`;
  return { token, url: `${base}/admin/api/${API_VERSION}/graphql.json` };
}

async function gql(item, env, query, variables = {}, fetchFn = fetch) {
  const { token, url } = creds(item, env);
  for (let attempt = 0; attempt < 3; attempt++) {
    let res;
    try {
      res = await fetchFn(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-shopify-access-token': token },
        body: JSON.stringify({ query, variables }),
      });
    } catch {
      throw new SourceError('Could not reach Shopify. Check the store address and try again.');
    }
    if (res.status === 401 || res.status === 403)
      throw new SourceError(
        'Shopify did not accept the access token. Check that it is the Admin API token and that the app is installed.',
      );
    if (res.status === 404) throw new SourceError('That store address was not found on Shopify.');
    if (res.status === 429 || res.status >= 500) {
      await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
      continue;
    }
    const json = await res.json().catch(() => null);
    if (!json) throw new SourceError('Shopify sent an answer that could not be read.');
    const throttled = (json.errors || []).some((error) => error.extensions?.code === 'THROTTLED');
    if (throttled) {
      await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
      continue;
    }
    if (json.errors?.length)
      throw new SourceError(
        `Shopify said: ${json.errors.map((error) => error.message).join('; ')}`.slice(0, 300),
      );
    return json.data;
  }
  throw new SourceError('Shopify is busy right now. Wait a minute and run it again.');
}

const money = (set) => Number(set?.shopMoney?.amount ?? set?.amount ?? 0) || 0;
const rupees = (number, rate) => Math.round((Number(number) || 0) * rate);
// Removes tags until none are left (one pass can leave a new tag behind), and decodes "&amp;" last so text such as
// "&amp;lt;" becomes "&lt;" and is not decoded twice.
const dropTags = (text) => {
  let previous;
  let current = text;
  do {
    previous = current;
    current = current.replace(/<[^>]*>/g, '');
  } while (current !== previous);
  return current.replace(/</g, '');
};
const plain = (html) =>
  dropTags(String(html || '').replace(/<\s*br\s*\/?>|<\/p>|<\/li>/gi, '\n'))
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

// ---- connection -----------------------------------------------------------------------------------------------------------------
export async function test(days, env, fetchFn) {
  const currentGql = await gql(
    days,
    env,
    `{ shop { name myshopifyDomain currencyCode }
       currentAppInstallation { accessScopes { handle } }
       productsCount { count }
       ordersCount { count } }`,
    {},
    fetchFn,
  );
  const scopes = (currentGql.currentAppInstallation?.accessScopes || []).map(
    (accessScope) => accessScope.handle,
  );
  const can = (text) => scopes.includes(text);
  return {
    shop: currentGql.shop.name,
    domain: currentGql.shop.myshopifyDomain,
    currency: currentGql.shop.currencyCode,
    counts: {
      products: currentGql.productsCount?.count ?? 0,
      orders: currentGql.ordersCount?.count ?? 0,
    },
    access: {
      products: can('read_products'),
      orders: can('read_orders') || can('read_all_orders'),
      allOrders: can('read_all_orders'),
    },
  };
}

// ---- products -------------------------------------------------------------------------------------------------------------------
const PRODUCT_FIELDS = `
  id title handle descriptionHtml status productType vendor tags
  options { name values }
  media(first: 10) { nodes { mediaContentType ... on MediaImage { image { url } } } }
  collections(first: 6) { nodes { title handle image { url } } }
  variants(first: 50) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id sku barcode price compareAtPrice inventoryQuantity
      selectedOptions { name value }
      inventoryItem { unitCost { amount } }
    }
  }`;

async function moreVariants(item, env, productId, after, fetchFn) {
  const out = [];
  let cursor = after;
  for (let index = 0; index < 20 && cursor; index++) {
    const currentGql = await gql(
      item,
      env,
      `query($id: ID!, $after: String) { product(id: $id) { variants(first: 50, after: $after) {
         pageInfo { hasNextPage endCursor }
         nodes { id sku barcode price compareAtPrice inventoryQuantity selectedOptions { name value } inventoryItem { unitCost { amount } } } } } }`,
      { id: productId, after: cursor },
      fetchFn,
    );
    const variants = currentGql.product?.variants;
    out.push(...(variants?.nodes || []));
    cursor = variants?.pageInfo?.hasNextPage ? variants.pageInfo.endCursor : null;
  }
  return out;
}

const SKIP_COLLECTIONS = /^(all|frontpage|home page|homepage)$/i;

function toProduct(product, variants, rate) {
  const real = variants.filter(
    (variant) =>
      !(variant.selectedOptions || []).every(
        (selectedOption) => selectedOption.value === 'Default Title',
      ),
  );
  const cats = (product.collections?.nodes || []).filter(
    (node) => !SKIP_COLLECTIONS.test(node.handle) && !SKIP_COLLECTIONS.test(node.title),
  );
  const images = (product.media?.nodes || [])
    .filter((node) => node.mediaContentType === 'IMAGE' && node.image?.url)
    .map((node) => node.image.url);
  return {
    source_id: product.id,
    name: product.title,
    slug: product.handle,
    description: plain(product.descriptionHtml),
    category: cats[0]?.title || product.productType || '',
    category_image: cats[0]?.image?.url || '',
    active: product.status === 'ACTIVE',
    images,
    tags: product.tags || [],
    vendor: product.vendor || '',
    variants: (real.length ? real : variants).map((item) => ({
      sku: item.sku || '',
      barcode: item.barcode || '',
      price: rupees(item.price, rate),
      compare_at: item.compareAtPrice ? rupees(item.compareAtPrice, rate) : 0,
      cost: item.inventoryItem?.unitCost?.amount
        ? rupees(item.inventoryItem.unitCost.amount, rate)
        : 0,
      stock: Math.max(0, Number(item.inventoryQuantity) || 0),
      options: Object.fromEntries(
        (item.selectedOptions || [])
          .filter((selectedOption) => selectedOption.value !== 'Default Title')
          .map((selectedOption) => [selectedOption.name, selectedOption.value]),
      ),
    })),
  };
}

async function productsPage(item, env, cursor, { rate = 1, size = 10 } = {}, fetchFn) {
  const currentGql = await gql(
    item,
    env,
    `query($after: String, $n: Int!) { products(first: $n, after: $after) {
       pageInfo { hasNextPage endCursor } nodes { ${PRODUCT_FIELDS} } } }`,
    { after: cursor || null, n: size },
    fetchFn,
  );
  const page = currentGql.products;
  const records = [];
  for (const node of page.nodes) {
    let variants = node.variants?.nodes || [];
    if (node.variants?.pageInfo?.hasNextPage)
      variants = variants.concat(
        await moreVariants(item, env, node.id, node.variants.pageInfo.endCursor, fetchFn),
      );
    records.push(toProduct(node, variants, rate));
  }
  return { records, next: page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null };
}

// ---- orders (and the customers on them) -----------------------------------------------------------------------------------------
const ORDER_FIELDS = `
  id name createdAt cancelledAt email phone note currencyCode
  displayFinancialStatus displayFulfillmentStatus paymentGatewayNames discountCodes
  subtotalPriceSet { shopMoney { amount } }
  totalShippingPriceSet { shopMoney { amount } }
  totalDiscountsSet { shopMoney { amount } }
  totalPriceSet { shopMoney { amount } }
  customer { firstName lastName email phone }
  shippingAddress { name address1 address2 city phone }
  billingAddress { name address1 address2 city phone }
  fulfillments { trackingInfo { company number url } }
  lineItems(first: 100) { nodes {
    title variantTitle sku quantity
    originalUnitPriceSet { shopMoney { amount } }
    discountedUnitPriceSet { shopMoney { amount } }
    variant { selectedOptions { name value } }
  } }`;

const STATUS = (object) => {
  if (object.cancelledAt) return 'cancelled';
  if (object.displayFulfillmentStatus === 'FULFILLED') return 'delivered';
  if (['PARTIALLY_FULFILLED', 'IN_PROGRESS', 'ON_HOLD'].includes(object.displayFulfillmentStatus))
    return 'shipped';
  return 'pending';
};
const gateway = (names = []) => {
  const lowerCase = names.join(' ').toLowerCase();
  if (/cash on delivery|cod|manual/.test(lowerCase)) return 'cod';
  if (/bank|transfer|deposit/.test(lowerCase)) return 'bank_transfer';
  return names.length ? 'bank_transfer' : 'cod';
};

function toOrder(object, rate) {
  const addr = object.shippingAddress || object.billingAddress || {};
  const cust = object.customer || {};
  const name =
    addr.name ||
    [cust.firstName, cust.lastName].filter(Boolean).join(' ') ||
    object.email ||
    'Customer';
  const track = (object.fulfillments || [])
    .flatMap((fulfillment) => fulfillment.trackingInfo || [])
    .find((item) => item.number);
  return {
    source_id: object.id,
    source: 'Shopify',
    paid: object.displayFinancialStatus === 'PAID',
    number: String(object.name || '').replace(/^#/, ''),
    created_at: object.createdAt,
    status: STATUS(object),
    name,
    email: String(object.email || cust.email || '').toLowerCase(),
    phone: addr.phone || object.phone || cust.phone || '',
    address: [addr.address1, addr.address2].filter(Boolean).join(', '),
    city: addr.city || '',
    note: object.note || '',
    payment_method: gateway(object.paymentGatewayNames),
    subtotal: rupees(money(object.subtotalPriceSet), rate),
    shipping: rupees(money(object.totalShippingPriceSet), rate),
    discount: rupees(money(object.totalDiscountsSet), rate),
    total: rupees(money(object.totalPriceSet), rate),
    coupon: (object.discountCodes || [])[0] || '',
    tracking: track
      ? { carrier: track.company || '', number: track.number, url: track.url || '' }
      : null,
    items: (object.lineItems?.nodes || []).map((node) => ({
      name: node.title,
      sku: node.sku || '',
      qty: Number(node.quantity) || 1,
      price: rupees(money(node.discountedUnitPriceSet) || money(node.originalUnitPriceSet), rate),
      original_price: rupees(money(node.originalUnitPriceSet), rate),
      options: Object.fromEntries(
        (node.variant?.selectedOptions || []).map((selectedOption) => [
          selectedOption.name,
          selectedOption.value,
        ]),
      ),
      variant_title: node.variantTitle || '',
    })),
  };
}

async function ordersPage(item, env, cursor, { rate = 1, size = 25 } = {}, fetchFn) {
  const currentGql = await gql(
    item,
    env,
    `query($after: String, $n: Int!) { orders(first: $n, after: $after, sortKey: CREATED_AT) {
       pageInfo { hasNextPage endCursor } nodes { ${ORDER_FIELDS} } } }`,
    { after: cursor || null, n: size },
    fetchFn,
  );
  return {
    records: currentGql.orders.nodes.map((node) => toOrder(node, rate)),
    next: currentGql.orders.pageInfo.hasNextPage ? currentGql.orders.pageInfo.endCursor : null,
  };
}

export default {
  id: 'shopify',
  name: 'Shopify',
  blurb: 'Bring products, collections and order history from a Shopify store.',
  fields: [
    { key: 'domain', label: 'Store address', placeholder: 'my-shop.myshopify.com' },
    {
      key: 'token',
      label: 'Admin API access token',
      secret: true,
      help: 'Shopify admin, Settings, Apps, Develop apps. Create an app, give it read access to products and orders (read_all_orders for orders older than 60 days), install it and copy the Admin API access token.',
    },
  ],
  entities: ['products', 'orders'],
  test,
  pages: { products: productsPage, orders: ordersPage },
};
