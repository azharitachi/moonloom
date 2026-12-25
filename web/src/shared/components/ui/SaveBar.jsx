import Button from './Button.jsx';

// Sticky bar at the bottom of long forms: tells the user whether there is anything to save.
export default function SaveBar({
  dirty = true,
  busy,
  onSave,
  label = 'Save changes',
  onCancel,
  cancelLabel = 'Discard',
  children,
}) {
  return (
    <div className={`savebar${dirty ? ' dirty' : ''}`}>
      <span className="savebar-state">
        {dirty ? (
          <>
            <i className="dot-live" /> Unsaved changes
          </>
        ) : (
          'All changes saved'
        )}
      </span>
      <div className="savebar-actions">
        {children}
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {cancelLabel}
          </Button>
        )}
        <Button
          type={onSave ? 'button' : 'submit'}
          onClick={onSave}
          loading={busy}
          disabled={!dirty}
        >
          {label}
        </Button>
      </div>
    </div>
  );
}
