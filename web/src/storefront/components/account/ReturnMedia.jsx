import { useState } from 'react';
import { accountApi } from '../../api/accountApi.js';
import Icon from '../../../shared/components/ui/Icon.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';

export const MAX_MEDIA = 5;
const ACCEPT = 'image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime';

// Photos and videos that show what is wrong. Each file is uploaded as soon as it is chosen.
export default function ReturnMedia({ value, onChange, upload = accountApi.upload }) {
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState('');
  const add = async (event) => {
    const files = [...event.target.files].slice(0, MAX_MEDIA - value.length);
    event.target.value = '';
    setError('');
    let next = value;
    for (const file of files) {
      setBusy((previousBusy) => previousBusy + 1);
      try {
        const currentUpload = await upload(file);
        next = [...next, { url: currentUpload.url, kind: currentUpload.kind }];
        onChange(next);
      } catch (err) {
        setError(err.message);
      } finally {
        setBusy((previousBusy) => previousBusy - 1);
      }
    }
  };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <span className="field-label">
        Photos or videos <em className="opt">Optional</em>
      </span>
      <div className="rmedia">
        {value.map((item, index) => (
          <div key={item.url} className="rmedia-item">
            {item.kind === 'video' ? (
              <video src={item.url} muted preload="metadata" />
            ) : (
              <img src={item.url} alt={`Attachment ${index + 1}`} />
            )}
            {item.kind === 'video' && <span className="rmedia-badge">Video</span>}
            <button
              type="button"
              className="rmedia-x"
              aria-label={`Remove attachment ${index + 1}`}
              onClick={() => onChange(value.filter((entry) => entry !== item))}
            >
              <Icon name="close" />
            </button>
          </div>
        ))}
        {busy > 0 && <div className="rmedia-item rmedia-wait">Uploading…</div>}
        {value.length + busy < MAX_MEDIA && (
          <label className="rmedia-add">
            <Icon name="upload" />
            <span>Add</span>
            <input
              type="file"
              className="sr-only"
              accept={ACCEPT}
              multiple
              onChange={add}
              aria-label="Add photos or videos"
            />
          </label>
        )}
      </div>
      <span className="field-hint muted">
        Up to {MAX_MEDIA}. Photos up to 8 MB, videos up to 25 MB. They help us decide faster.
      </span>
      <ErrorMessage message={error} />
    </div>
  );
}
