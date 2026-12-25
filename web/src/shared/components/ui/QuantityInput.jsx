import Icon from './Icon.jsx';

export default function QuantityInput({ value, max = 20, onChange }) {
  return (
    <div className="qty">
      <button
        type="button"
        onClick={() => onChange(value - 1)}
        disabled={value <= 1}
        aria-label="Decrease"
      >
        <Icon name="minus" />
      </button>
      <span aria-live="polite">{value}</span>
      <button
        type="button"
        onClick={() => onChange(value + 1)}
        disabled={value >= max}
        aria-label="Increase"
      >
        <Icon name="plus" />
      </button>
    </div>
  );
}
