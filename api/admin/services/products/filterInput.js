// Checks the admin's filter form.
import { badRequest } from '../../../shared/lib/http.js';
import { LIMITS as limits } from '../../../shared/lib/limits.js';
import { DISPLAYS } from '../../lib/filterDisplays.js';
import * as validate from '../../../shared/lib/validate.js';

function parseValues(list) {
  if (!Array.isArray(list)) return [];
  if (list.length > limits.maxFilterValues)
    throw badRequest(`A filter can have at most ${limits.maxFilterValues} values`);
  const seen = new Set();
  return list.map((item) => {
    const label = validate.text(item.label, 'Value', { max: limits.filterValue });
    if (seen.has(label.toLowerCase())) throw badRequest(`Duplicate value: ${label}`);
    seen.add(label.toLowerCase());
    const swatch =
      typeof item.swatch === 'string' && /^#[0-9a-f]{6}$/i.test(item.swatch) ? item.swatch : null;
    return { id: typeof item.id === 'string' && item.id ? item.id : null, label, swatch };
  });
}

export function parseFilter(body, type = 'custom') {
  const allowed = DISPLAYS[type];
  return {
    label: validate.text(body.label, 'Label', { max: limits.filterName }),
    display: allowed.includes(body.display) ? body.display : allowed[0],
    is_active: validate.flag(body.is_active ?? true),
    collapsed: validate.flag(body.collapsed),
    // null = "not sent, leave existing values alone"
    values: body.values === undefined ? null : parseValues(body.values),
  };
}
