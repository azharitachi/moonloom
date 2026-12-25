// Reads the period and the filters from the request (dates, time zone, branch, channel...).
import { badRequest } from '../../../shared/lib/http.js';
import { nowIso } from '../../../shared/lib/ids.js';
import { DAY } from './math.js';
import { CHANNELS, GROUPS, MAX_DAYS, STATUSES } from './list.js';

// ---- the period and the filters ------------------------------------------------------------------------------------------------
export function parseRange({ from, to, tz } = {}) {
  const valid = (data) =>
    /^\d{4}-\d{2}-\d{2}$/.test(data || '') &&
    !Number.isNaN(Date.parse(`${data}T00:00:00Z`)) &&
    new Date(`${data}T00:00:00Z`).toISOString().slice(0, 10) === data;
  const off = Math.max(-840, Math.min(840, Number(tz) || 0));
  const dayOf = (iso) => new Date(Date.parse(iso) + off * 60000).toISOString().slice(0, 10);
  const today = dayOf(nowIso());
  if (from !== undefined && from !== '' && !valid(from))
    throw badRequest('The start date is not a date');
  if (to !== undefined && to !== '' && !valid(to)) throw badRequest('The end date is not a date');
  const item = from || to || today;
  const text = to || today;
  if (item > text) throw badRequest('The start date is after the end date');
  const days =
    Math.round((Date.parse(`${text}T00:00:00Z`) - Date.parse(`${item}T00:00:00Z`)) / DAY) + 1;
  if (days > MAX_DAYS) throw badRequest('Choose at most one year at a time');
  const startOf = (data) => new Date(Date.parse(`${data}T00:00:00Z`) - off * 60000).toISOString();
  const next = new Date(Date.parse(`${text}T00:00:00Z`) + DAY).toISOString().slice(0, 10);
  return { from: item, to: text, days, tz: off, a: startOf(item), b: startOf(next), dayOf };
}

export function parseFilters(query = {}) {
  const pick = (value, list, name, dflt) => {
    if (value === undefined || value === '') return dflt;
    if (!list.includes(value)) throw badRequest(`Unknown ${name}`);
    return value;
  };
  const text = (value, max = 100) =>
    String(value ?? '')
      .trim()
      .slice(0, max);
  const status =
    query.status === undefined || query.status === ''
      ? ''
      : query.status === 'all'
        ? 'all'
        : pick(query.status, STATUSES, 'status');
  const lim = Number(query.limit);
  return {
    channel: pick(query.channel, CHANNELS, 'channel', 'all'),
    branch: text(query.branch, 64),
    status,
    payment: text(query.payment, 30),
    category: text(query.category, 64),
    search: text(query.q).toLowerCase(),
    group: pick(query.group, GROUPS, 'grouping', 'day'),
    compare: query.compare === '1' || query.compare === 'true',
    by: query.by === 'variant' ? 'variant' : 'product',
    sort: ['revenue', 'units', 'profit', 'orders', 'spent', 'last'].includes(query.sort)
      ? query.sort
      : '',
    repeat: query.repeat === '1' || query.repeat === 'true',
    stock: ['all', 'low', 'out', 'in'].includes(query.stock) ? query.stock : 'all',
    threshold:
      Number.isInteger(Number(query.threshold)) &&
      Number(query.threshold) >= 0 &&
      Number(query.threshold) <= 10000 &&
      query.threshold !== undefined &&
      query.threshold !== ''
        ? Number(query.threshold)
        : 5,
    returnStatus: ['requested', 'approved', 'received', 'rejected'].includes(query.returnStatus)
      ? query.returnStatus
      : '',
    limit: Number.isFinite(lim) && lim > 0 ? Math.min(500, Math.floor(lim)) : 100,
  };
}
