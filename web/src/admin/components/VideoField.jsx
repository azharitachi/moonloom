import { useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import { LIMITS as limits } from '../../shared/lib/limits.js';
import { VIDEO_HELP, videoSource } from '../../../../api/shared/lib/video.js';

const MAX_MB = 25;

// One promotional video: upload a short clip (MP4, WebM or MOV), or paste a YouTube or Vimeo link.
export default function VideoField({ label, value, onChange, hint }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const source = videoSource(value);
  const problem = error || (value && !source ? `${VIDEO_HELP}.` : '');

  const preview = source?.kind === 'file' && (
    // eslint-disable-next-line jsx-a11y/media-has-caption -- the store's own clip: there is no caption file to attach
    <video className="videofield-preview" src={source.src} controls preload="metadata" />
  );

  const upload = async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(
        `Videos can be up to ${MAX_MB} MB. For a longer video, paste a YouTube or Vimeo link.`,
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      onChange((await adminApi.upload(file)).url);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="imgfield imgfield-wide">
        <div className="imgfield-main">
          <input
            placeholder="Paste a YouTube or Vimeo link"
            maxLength={limits.imageUrl}
            value={value}
            data-testid="video-link"
            onChange={(event) => {
              setError('');
              onChange(event.target.value);
            }}
          />
          <div className="imgfield-actions">
            <label className="btn btn-soft btn-sm">
              {busy ? 'Uploading…' : 'Upload a video'}
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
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
      {preview}
      {source?.kind === 'embed' && (
        <span className="field-hint">A hosted video: it plays inside your page.</span>
      )}
      {hint && <span className="field-hint">{hint}</span>}
      {problem && (
        <span className="field-hint" style={{ color: 'var(--danger)' }}>
          {problem}
        </span>
      )}
    </div>
  );
}
