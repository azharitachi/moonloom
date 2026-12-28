// Checks the admin's product and category forms.
import { badRequest } from '../../../shared/lib/http.js';
import { slugify } from '../../../shared/lib/slug.js';
import { LIMITS as limits } from '../../../shared/lib/limits.js';
import * as validate from '../../../shared/lib/validate.js';
import { parseLaunch } from '../../../shared/services/products/launch.js';
import { normalizeBarcode } from '../../../shared/services/products/barcodes.js';
import { cleanProductRate } from '../../../shared/services/tax/index.js';
import { extraFromInput, extraSignature } from '../../../shared/lib/options.js';
import { VIDEO_HELP, videoSource } from '../../../shared/lib/video.js';

function parseVariants(
  list,
  basePrice,
  extraKeys,
  { stock, sku, barcode, maxVariants, ask = false } = {},
) {
  if (list != null && !Array.isArray(list)) throw badRequest('Variants must be a list');
  // no variants sent: a plain product, stored as one "Standard" variant so stock, cart and orders work the same
  if (!list || !list.length) list = [{ stock: stock ?? 0, sku: sku ?? null, barcode }];
  if (list.length > maxVariants)
    throw badRequest(`Your plan allows up to ${maxVariants} variants for one product`);
  const seen = new Set();
  return list.map((item) => {
    const variant = {
      id: typeof item.id === 'string' && item.id ? item.id : null,
      size:
        validate.text(item.size, 'Option 1', { max: limits.option1, required: false }) ||
        'Standard',
      color:
        validate.text(item.color, 'Option 2', { max: limits.option2, required: false }) ||
        'Standard',
      extra: extraFromInput(item.extra, extraKeys),
      sku: validate.text(item.sku, 'SKU', { max: limits.sku, required: false }) || null,
      barcode: normalizeBarcode(item.barcode),
      stock: validate.int(item.stock, 'Stock', { max: limits.stock }),
      // blank = same as the product price
      // "contact for price" on this variant: it has no price of its own (a whole product on request needs none either)
      price_on_request: validate.flag(item.price_on_request) ? 1 : 0,
      price:
        ask || validate.flag(item.price_on_request) || item.price === '' || item.price == null
          ? null
          : validate.money(item.price, 'Variant price'),
      cost_price:
        item.cost_price === '' || item.cost_price == null
          ? null
          : validate.money(item.cost_price, 'Variant purchase price', { min: 0 }),
    };
    if (variant.price === basePrice) variant.price = null;
    const key = `${variant.size}|${variant.color}|${extraSignature(variant.extra)}`.toLowerCase();
    if (seen.has(key))
      throw badRequest(
        `Duplicate variant: ${[variant.size, variant.color, ...Object.values(variant.extra)].join(' / ')}`,
      );
    seen.add(key);
    return variant;
  });
}

// extraKeys: the extra options this store has (values for any other key are dropped)
export function parseProduct(body, { extraKeys = null, maxVariants = limits.maxVariants } = {}) {
  const launch = parseLaunch(body);
  const tba = !!launch?.price_tba;
  // "contact for price": the shopper is asked to contact the store. Like a price still to be announced, it is saved as 0 and never shown
  // or charged; unlike it, the product is on sale and shoppers can enquire about it.
  const ask = !tba && validate.flag(body.price_on_request);
  const price = tba || ask ? 0 : validate.money(body.price, 'Price');
  const compare =
    !tba && !ask && body.compare_at_price
      ? validate.money(body.compare_at_price, 'Price before discount', { min: 0 })
      : null;
  const images = Array.isArray(body.images)
    ? body.images
        .filter((image) => typeof image === 'string' && image.trim())
        .map((image) => image.trim().slice(0, limits.imageUrl))
        .slice(0, limits.maxImages)
    : [];
  const video = String(body.video_url || '').trim();
  if (video && !videoSource(video)) throw badRequest(`Video: ${VIDEO_HELP}`);
  return {
    category_id: validate.text(body.category_id, 'Category', { max: 64 }),
    name: validate.text(body.name, 'Name', { max: limits.productName }),
    slugBase: (body.slug ? slugify(body.slug) : body.name).slice(0, limits.slug),
    description:
      validate.text(body.description, 'Description', {
        max: limits.productDescription,
        required: false,
      }) || null,
    price,
    price_on_request: ask ? 1 : 0,
    compare_at_price: compare && compare > price ? compare : null,
    launch,
    cost_price:
      body.cost_price === '' || body.cost_price == null
        ? null
        : validate.money(body.cost_price, 'Purchase price', { min: 0 }),
    tax_rate: body.tax_rate === undefined ? undefined : cleanProductRate(body.tax_rate), // undefined = leave as it is
    images,
    video_url: video,
    is_active: validate.flag(body.is_active),
    is_featured: validate.flag(body.is_featured),
    rx_required: body.rx_required === undefined ? undefined : validate.flag(body.rx_required), // pharmacy: undefined = leave as it is
    value_ids: Array.isArray(body.value_ids)
      ? [...new Set(body.value_ids.filter((value_id) => typeof value_id === 'string'))].slice(
          0,
          limits.maxProductValues,
        )
      : [],
    variants: parseVariants(
      tba
        ? Array.isArray(body.variants)
          ? body.variants.map((variant) => ({ ...variant, price: null }))
          : body.variants
        : body.variants,
      price,
      extraKeys,
      { stock: body.stock, sku: body.sku, barcode: body.barcode, maxVariants, ask },
    ),
  };
}

export function parseCategory(body) {
  return {
    name: validate.text(body.name, 'Name', { max: limits.categoryName }),
    slugBase: (body.slug ? slugify(body.slug) : body.name).slice(0, limits.slug),
    image_url:
      validate.text(body.image_url, 'Image', { max: limits.imageUrl, required: false }) || null,
    sort_order: validate.int(body.sort_order ?? 0, 'Sort order', { max: limits.sortOrder }),
    is_active: validate.flag(body.is_active ?? 1),
  };
}
