import { useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import Icon from '../../shared/components/ui/Icon.jsx';
import { ErrorMessage } from '../../shared/components/ui/Feedback.jsx';
import { LIMITS as limits } from '../../shared/lib/limits.js';

// Product photos: upload (R2) or paste a URL. First photo is the cover.
export default function ImageEditor({ images, onChange }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const addUrl = () => {
    if (!url.trim()) return;
    onChange([...images, url.trim()]);
    setUrl('');
  };

  const upload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      onChange([...images, (await adminApi.upload(file)).url]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  };

  const makeCover = (index) =>
    onChange([images[index], ...images.filter((_, position) => position !== index)]);

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="thumbs">
        {images.map((src, index) => (
          <div key={src + index} className="thumb">
            <img src={src} alt="" />
            {index === 0 ? (
              <span className="cover-tag">Cover</span>
            ) : (
              <button type="button" className="cover-btn" onClick={() => makeCover(index)}>
                Make cover
              </button>
            )}
            <button
              type="button"
              className="thumb-x"
              onClick={() => onChange(images.filter((_, position) => position !== index))}
              aria-label="Remove photo"
            >
              <Icon name="close" />
            </button>
          </div>
        ))}
        <label className="thumb thumb-add">
          <Icon name="upload" />
          <span>{busy ? 'Uploading…' : 'Upload photo'}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={upload}
            disabled={busy}
            className="sr-only"
          />
        </label>
      </div>
      <p className="field-hint">
        JPG, PNG or WebP, portrait (4:5) works best. Tap “Make cover” to choose the main photo.
      </p>
      <div className="row">
        <input
          maxLength={limits.imageUrl}
          placeholder="Or paste an image link, e.g. https://…/photo.jpg"
          aria-label="Image link"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              addUrl();
            }
          }}
        />
        <button
          type="button"
          className="btn btn-soft btn-sm"
          onClick={addUrl}
          disabled={!url.trim()}
        >
          Add link
        </button>
      </div>
      <ErrorMessage message={error} />
    </div>
  );
}
