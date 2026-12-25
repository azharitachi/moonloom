import Chip from '../../shared/components/ui/Chip.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';

// For every custom filter the admin created (Brand, Material, Type …) choose this product's values.
export default function AttributePickers({ filters, valueIds, onChange }) {
  const custom = filters.filter((filter) => filter.type === 'custom');
  if (!custom.length) {
    return (
      <Callout tone="tip" title="No custom filters yet">
        Create filters like Brand or Material under{' '}
        <a className="link" href="/admin/filters">
          Filters
        </a>
        , then tag your products here.
      </Callout>
    );
  }
  const toggle = (id) =>
    onChange(
      valueIds.includes(id) ? valueIds.filter((valueId) => valueId !== id) : [...valueIds, id],
    );
  return (
    <div className="stack" style={{ gap: 18 }}>
      {custom.map((item) => (
        <div key={item.id}>
          <h3 className="pick-title">
            {item.label} {!item.is_active && <span className="muted">(hidden from shoppers)</span>}
          </h3>
          <div className="chip-row">
            {item.values.map((value) => (
              <Chip
                key={value.id}
                active={valueIds.includes(value.id)}
                swatch={item.display === 'swatches' ? value.swatch || '#e5dde8' : undefined}
                onClick={() => toggle(value.id)}
              >
                {value.label}
              </Chip>
            ))}
            {!item.values.length && <span className="muted">No values yet</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
