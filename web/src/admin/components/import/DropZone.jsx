import { useRef, useState } from 'react';
import Icon from '../../../shared/components/ui/Icon.jsx';

// Drag & drop (or tap to browse) for one .xlsx file. Shows the chosen file as a card.
export default function DropZone({ file, sheets, busy, onFile, onClear }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const take = (item) => item && onFile(item);

  if (file) {
    return (
      <div className="dz-file">
        <span className="dz-ficon">
          <Icon name="box" />
        </span>
        <div className="dz-meta">
          <b>{file.name}</b>
          <span className="muted">
            {(file.size / 1024).toFixed(file.size < 10240 ? 1 : 0)} KB{busy ? ' · reading…' : ''}
          </span>
          {sheets && (
            <div className="dz-sheets">
              {Object.entries(sheets).map(([name, rows]) => (
                <span key={name} className="dz-chip">
                  <b>{name}</b> {rows.length}
                </span>
              ))}
            </div>
          )}
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}>
          Change
        </button>
      </div>
    );
  }
  return (
    <div
      className={`dz ${over ? 'over' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => input.current?.click()}
      onKeyDown={(event) =>
        (event.key === 'Enter' || event.key === ' ') &&
        (event.preventDefault(), input.current?.click())
      }
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        take(event.dataTransfer.files[0]);
      }}
    >
      <span className="dz-icon">
        <Icon name="upload" />
      </span>
      <strong>Drop your Excel file here</strong>
      <span className="muted">or tap to browse · .xlsx up to 5 MB</span>
      <input
        ref={input}
        type="file"
        hidden
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(event) => {
          take(event.target.files[0]);
          event.target.value = '';
        }}
      />
    </div>
  );
}
