// Checks the admin's promotion form.
import { badRequest } from '../../../shared/lib/http.js';
import { LIMITS as limits } from '../../../shared/lib/limits.js';
import * as validate from '../../../shared/lib/validate.js';
import { VIDEO_HELP, videoSource } from '../../../shared/lib/video.js';

export const KINDS = ['product', 'variant', 'bundle', 'order'];
const TYPES = {
  product: ['percent', 'amount'],
  variant: ['percent', 'amount'],
  bundle: ['percent', 'amount', 'fixed'],
  order: ['percent', 'amount'],
};

const date = (value, name) => {
  if (!value) return null;
  const currentDate = new Date(value);
  if (Number.isNaN(currentDate.getTime())) throw badRequest(`${name} is not a valid date`);
  return currentDate.toISOString();
};

// Validates the promotion form. Everything the shop later trusts is checked here.
export function parseDiscount(body) {
  const { kind } = body;
  if (!KINDS.includes(kind)) throw badRequest('Choose what the promotion applies to');
  const { type } = body;
  if (!TYPES[kind].includes(type)) throw badRequest('Choose how the price is reduced');
  const value = validate.int(body.value, type === 'percent' ? 'Percent' : 'Discount amount', {
    min: 1,
    max: type === 'percent' ? limits.promoPercent : limits.promoMoney,
  });

  const items = (Array.isArray(body.items) ? body.items : []).map((item) => ({
    product_id: validate.text(item.product_id, 'Product', { max: 64 }),
    variant_id:
      kind === 'variant' || (kind === 'bundle' && item.variant_id)
        ? validate.text(item.variant_id, 'Variant', { max: 64 })
        : null,
    qty:
      kind === 'bundle'
        ? validate.int(item.qty || 1, 'Quantity', { min: 1, max: limits.qtyPerLine })
        : 1,
  }));
  if (kind !== 'order' && !items.length)
    throw badRequest(
      kind === 'bundle'
        ? 'Add the products that make up the bundle'
        : 'Choose at least one product',
    );
  if (kind === 'bundle' && items.length < 2 && !items.some((item) => item.qty > 1))
    throw badRequest('A bundle needs at least two items (or two of the same item)');
  if (kind === 'variant' && items.some((item) => !item.variant_id))
    throw badRequest('Choose the exact variants for this promotion');
  if (items.length > limits.maxPromoItems) throw badRequest('Too many items in one promotion');

  const starts_at = date(body.starts_at, 'Start');
  const ends_at = date(body.ends_at, 'End');
  if (starts_at && ends_at && ends_at <= starts_at)
    throw badRequest('The end must be after the start');

  const code = validate
    .text(body.code, 'Code', { max: limits.promoCode.max, required: false })
    .toUpperCase()
    .replace(/\s+/g, '');
  if (code && !/^[A-Z0-9_-]{3,30}$/.test(code))
    throw badRequest('A code can use letters, numbers, - and _ only (3-30 characters)');

  const video = String(body.video_url || '').trim();
  if (video && !videoSource(video)) throw badRequest(`Video: ${VIDEO_HELP}`);
  return {
    name: validate.text(body.name, 'Name', { max: limits.promoName }),
    description:
      validate.text(body.description, 'Description', { max: limits.promoNote, required: false }) ||
      null,
    kind,
    type,
    value,
    items,
    starts_at,
    ends_at,
    is_active: validate.flag(body.is_active),
    code: code || null,
    min_order:
      kind === 'order'
        ? validate.int(body.min_order || 0, 'Minimum order', { min: 0, max: limits.promoMoney })
        : 0,
    usage_limit:
      body.usage_limit === '' || body.usage_limit == null
        ? null
        : validate.int(body.usage_limit, 'Usage limit', { min: 1, max: limits.promoUses }),
    badge: validate.text(body.badge, 'Badge', { max: limits.promoBadge, required: false }) || null,
    video_url: video,
  };
}
