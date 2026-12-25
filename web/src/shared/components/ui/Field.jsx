import { iconFor } from '../../lib/fieldIcon.js';
import { formatPhone } from '../../lib/phone.js';
import Counter from './Counter.jsx';
import Icon from './Icon.jsx';

// Label + input (or any control passed as children).
// label: what it is · hint: what it does · example: "e.g. …" · prefix/suffix: unit shown inside the box
// optional: tags the field "Optional" · required adds a * · error: red message under the field
// maxLength shows a live counter near the limit; a number above `max` is flagged straight away.
// Short answers get a short box: about as wide as the longest thing that can be typed (plus room for the unit).
function boxWidth({ type, maxLength, max, prefix, suffix }) {
  // room for the unit itself: a long one like "days before" must not squeeze the number out
  const extra = (prefix ? String(prefix).length + 2 : 0) + (suffix ? String(suffix).length + 2 : 0);
  if (type === 'number' && max != null) return `${Math.max(12, String(max).length + 8 + extra)}ch`;
  if (type !== 'number' && maxLength && maxLength <= 40)
    return `${Math.max(16, maxLength + 8 + extra)}ch`;
  return undefined;
}

export default function Field({
  label,
  hint,
  example,
  prefix,
  suffix,
  optional,
  error,
  icon,
  children,
  phone,
  ...inputProps
}) {
  // phone: a Pakistani number, spaced as it is typed (0300 1234567). phone="international" always shows +92 (WhatsApp).
  if (phone) {
    const international = phone === 'international';
    const { onChange } = inputProps;
    inputProps.type = 'tel';
    inputProps.inputMode = 'tel';
    inputProps.maxLength = Math.max(inputProps.maxLength || 0, 16); // the spaces and +92 count
    inputProps.value = formatPhone(inputProps.value, { international });
    inputProps.onChange = (event) => {
      event.target.value = formatPhone(event.target.value, { international });
      onChange?.(event);
    };
  }
  const { maxLength, max, value, type } = inputProps;
  const tooBig =
    type === 'number' &&
    max != null &&
    value !== '' &&
    value != null &&
    Number(value) > Number(max);
  const problem = error || (tooBig ? `Can't be more than ${Number(max).toLocaleString()}` : '');
  const currentBoxWidth = boxWidth({ ...inputProps, prefix, suffix });
  // a unit (Rs., %) already sits in front of the box, so it doubles as the icon
  const iconName = icon === false ? null : icon || iconFor(label, inputProps);
  const lead = !children && !prefix && iconName;
  const input = <input aria-invalid={problem ? true : undefined} {...inputProps} />;
  return (
    <label className={`field${problem ? ' has-error' : ''}`}>
      <span className="field-label">
        {children && iconName && <Icon name={iconName} className="icon label-icon" />}
        {label}
        {inputProps.required && (
          <b className="req" aria-hidden="true">
            {' '}
            *
          </b>
        )}
        {optional && <em className="opt">Optional</em>}
      </span>
      {children ||
        (prefix || suffix ? (
          <span className="input-wrap" style={currentBoxWidth && { '--w': currentBoxWidth }}>
            {prefix && <i className="affix">{prefix}</i>}
            {input}
            {suffix && <i className="affix">{suffix}</i>}
          </span>
        ) : lead || currentBoxWidth ? (
          <span
            className={`input-wrap${lead ? ' has-icon' : ''}`}
            style={currentBoxWidth && { '--w': currentBoxWidth }}
          >
            {lead && <Icon name={iconName} className="icon field-icon" />}
            {input}
          </span>
        ) : (
          input
        ))}
      {hint && <span className="field-hint">{hint}</span>}
      {example && <span className="field-example">e.g. {example}</span>}
      {maxLength && type !== 'number' && typeof value === 'string' && (
        <Counter value={value} max={maxLength} />
      )}
      {problem && (
        <span className="field-error" role="alert">
          {problem}
        </span>
      )}
    </label>
  );
}
