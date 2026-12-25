import { useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import Icon from '../../../shared/components/ui/Icon.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';

// One image: upload (R2) or paste a URL.
export default function ImageField({ label, value, onChange, hint }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      onChange((await adminApi.upload(file)).url);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  };
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="imgfield">
        <div className="imgfield-thumb">
          {value ? <img src={value} alt="" /> : <Icon name="plus" />}
        </div>
        <div className="imgfield-main">
          <input
            placeholder="Paste image URL"
            maxLength={limits.imageUrl}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
          <div className="imgfield-actions">
            <label className="btn btn-soft btn-sm">
              {busy ? 'Uploading…' : 'Upload'}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={upload}
                disabled={busy}
              />
            </label>
            {value && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange('')}>
                Remove
              </button>
            )}
          </div>
        </div>
      </div>
      {hint && <span className="field-hint">{hint}</span>}
      {error && (
        <span className="field-hint" style={{ color: 'var(--danger)' }}>
          {error}
        </span>
      )}
    </div>
  );
}
