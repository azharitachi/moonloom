import { clearAll, clearFilter, filterKeys, listOf, toggleValue } from '../../lib/filterParams.js';
import { formatPrice } from '../../../shared/lib/format.js';
import Icon from '../../../shared/components/ui/Icon.jsx';

function Removable({ label, onRemove }) {
  return (
    <button type="button" className="chip active" onClick={onRemove} aria-label={`Remove ${label}`}>
      {label} <Icon name="close" style={{ width: 14, height: 14 }} />
    </button>
  );
}

// Applied filters as removable chips, so shoppers always see (and can undo) what narrows the list.
export default function ActiveFilters({ facets, params, apply }) {
  const chips = [];
  for (const key of filterKeys(params)) {
    const facet = facets.find((currentFacet) => currentFacet.slug === key);
    for (const value of listOf(params, key)) {
      const label =
        facet?.options?.find((option) => option.value.toLowerCase() === value.toLowerCase())
          ?.label || value;
      chips.push({
        id: `${key}:${value}`,
        label: facet && facet.type !== 'category' ? `${facet.label}: ${label}` : label,
        remove: () => apply(toggleValue(params, key, value)),
      });
    }
  }
  const min = params.get('minPrice');
  const max = params.get('maxPrice');
  if (min || max) {
    const label =
      min && max
        ? `${formatPrice(min)} – ${formatPrice(max)}`
        : min
          ? `From ${formatPrice(min)}`
          : `Up to ${formatPrice(max)}`;
    chips.push({ id: 'price', label, remove: () => apply(clearFilter(params, 'price')) });
  }
  if (params.get('deal'))
    chips.push({
      id: 'deal',
      label: 'Special offer',
      remove: () => apply(clearFilter(params, 'deal')),
    });
  if (params.get('sale') === '1')
    chips.push({ id: 'sale', label: 'On sale', remove: () => apply(clearFilter(params, 'sale')) });
  if (!chips.length) return null;

  return (
    <div className="scroll-row active-filters">
      {chips.map((chip) => (
        <Removable key={chip.id} label={chip.label} onRemove={chip.remove} />
      ))}
      <button
        type="button"
        className="link-btn"
        onClick={() => apply(clearAll(params))}
        style={{ whiteSpace: 'nowrap', padding: '0 8px' }}
      >
        Clear all
      </button>
    </div>
  );
}
