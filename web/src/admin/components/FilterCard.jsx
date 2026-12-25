import Icon from '../../shared/components/ui/Icon.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';

const TYPE_LABEL = {
  category: 'Built-in',
  price: 'Built-in',
  size: 'Built-in',
  color: 'Built-in',
  option: 'Product option',
  custom: 'Custom',
};
const DISPLAY_LABEL = { chips: 'chips', list: 'list', swatches: 'swatches', range: 'price ranges' };

export default function FilterCard({ filter, first, last, onMove, onToggle, onEdit }) {
  const preview = filter.values
    .slice(0, 4)
    .map((value) => value.label)
    .join(', ');
  return (
    <div className={`fcard${filter.is_active ? '' : ' off'}`}>
      <div className="fcard-order">
        <button
          type="button"
          className="icon-btn"
          disabled={first}
          onClick={() => onMove(-1)}
          aria-label={`Move ${filter.label} up`}
        >
          <Icon name="up" />
        </button>
        <button
          type="button"
          className="icon-btn"
          disabled={last}
          onClick={() => onMove(1)}
          aria-label={`Move ${filter.label} down`}
        >
          <Icon name="down" />
        </button>
      </div>
      <button type="button" className="fcard-main" onClick={onEdit}>
        <strong>{filter.label}</strong>
        <span className="muted">
          {TYPE_LABEL[filter.type]} · {DISPLAY_LABEL[filter.display]}
          {(filter.type === 'custom' || filter.type === 'option') &&
            filter.values.length > 0 &&
            ` · ${filter.values.length} option${filter.values.length === 1 ? '' : 's'}`}
        </span>
        {preview && (
          <span className="fcard-values">
            {preview}
            {filter.values.length > 4 ? '…' : ''}
          </span>
        )}
      </button>
      <Switch label={`Show ${filter.label}`} checked={filter.is_active} onChange={onToggle} />
    </div>
  );
}
