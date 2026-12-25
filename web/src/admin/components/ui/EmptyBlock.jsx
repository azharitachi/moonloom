import Button from '../../../shared/components/ui/Button.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';

// Shown when a list has nothing to show: says why and what to do next.
export default function EmptyBlock({ icon = 'box', title, text, action, to, onAction }) {
  return (
    <div className="eblock">
      <span className="eblock-icon">
        <Icon name={icon} />
      </span>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action && (
        <Button to={to} onClick={onAction} size="sm">
          {action}
        </Button>
      )}
    </div>
  );
}
