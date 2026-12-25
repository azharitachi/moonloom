import { listOf, setPrice, toggleValue } from '../../lib/filterParams.js';
import { ChipOptions, ListOptions, SwatchOptions } from './OptionGroups.jsx';
import PriceRange from './PriceRange.jsx';

const RENDERERS = { chips: ChipOptions, swatches: SwatchOptions, list: ListOptions };

export const selectedOf = (facet, params) =>
  facet.type === 'price'
    ? params.get('minPrice') || params.get('maxPrice')
      ? ['x']
      : []
    : listOf(params, facet.slug);

// The options of one filter (no heading). Shared by the accordion section and the top-bar popover.
export default function FilterBody({ facet, params, apply }) {
  if (facet.type === 'price') {
    return (
      <PriceRange
        facet={facet}
        params={params}
        onPrice={(min, max) => apply(setPrice(params, min, max))}
      />
    );
  }
  const selected = listOf(params, facet.slug);
  const isOn = (object) =>
    selected.some((item) => item.toLowerCase() === object.value.toLowerCase());
  const Options = RENDERERS[facet.display] || ChipOptions;
  return (
    <Options
      facet={facet}
      isOn={isOn}
      onToggle={(value) => apply(toggleValue(params, facet.slug, value.value))}
    />
  );
}
