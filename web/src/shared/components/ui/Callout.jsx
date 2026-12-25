import Icon from './Icon.jsx';

const ICON = { info: 'eye', tip: 'sliders', warn: 'clock', danger: 'trash', ok: 'check' };

// A short highlighted note. tone: info | tip | warn | danger | ok; icon overrides the tone's icon
export default function Callout({ tone = 'info', icon, title, children }) {
  return (
    <div className={`callout callout-${tone}`} role={tone === 'danger' ? 'alert' : undefined}>
      <Icon name={icon || ICON[tone] || 'eye'} />
      <div>
        {title && <strong>{title}</strong>}
        <div>{children}</div>
      </div>
    </div>
  );
}
