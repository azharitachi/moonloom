import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { GUIDE } from '../../lib/shortcuts.js';

export function Keys({ keys }) {
  return (
    <span className="kbd-group">
      {keys.map((key, index) => (
        <span key={index}>
          {index > 0 && <i>+</i>}
          <kbd>{key}</kbd>
        </span>
      ))}
    </span>
  );
}

// Every shortcut in one place. Opens with Ctrl/Cmd + /
export default function ShortcutGuide({ open, onClose }) {
  return (
    <Sheet open={open} onClose={onClose} title="Keyboard shortcuts" variant="drawer">
      <div className="guide">
        <p className="muted">
          Work without the mouse. Shortcuts use Alt or Ctrl, so typing in a field never triggers one
          by accident.
        </p>
        {GUIDE.map((item) => (
          <section key={item.title}>
            <h3>{item.title}</h3>
            {item.note && <p className="guide-note">{item.note}</p>}
            <dl>
              {item.rows.map(([keys, text]) => (
                <div key={keys.join('+') + text}>
                  <dt>
                    <Keys keys={keys} />
                  </dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
