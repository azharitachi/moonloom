import { useEffect, useRef, useState } from 'react';
import { rxApi } from '../../api/rxApi.js';
import Button from '../ui/Button.jsx';
import Field from '../ui/Field.jsx';
import Icon from '../ui/Icon.jsx';

const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_MB = 8;

// Photo / PDF of a prescription + who it is for. Sits inside the checkout form, so it never submits it (Enter just moves on).
// upload: (FormData) => Promise<{id, token, ...}>; defaults to the shopper upload.
export default function RxUploadForm({
  onDone,
  upload = rxApi.upload,
  defaults = {},
  label = 'Upload prescription',
  phoneRequired = false,
  children,
}) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [item, setItem] = useState({
    patientName: defaults.patientName || '',
    patientPhone: defaults.patientPhone || '',
    doctorName: '',
    doctorReg: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);
  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setPreview('');
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const set = (patch) => setItem((previous) => ({ ...previous, ...patch }));
  const noEnter = (event) => {
    if (event.key === 'Enter') event.preventDefault();
  };

  const pick = (event) => {
    const next = event.target.files?.[0];
    event.target.value = '';
    if (!next) return;
    if (!TYPES.includes(next.type)) {
      setError('Use a JPG, PNG or WebP photo, or a PDF.');
      return;
    }
    if (next.size > MAX_MB * 1024 * 1024) {
      setError(`The file can be up to ${MAX_MB} MB.`);
      return;
    }
    setError('');
    setFile(next);
  };
  const send = async () => {
    setError('');
    if (!file) return setError('Attach a photo or PDF of the prescription.');
    if (!item.patientName.trim()) return setError('Enter the patient’s name.');
    if (!item.doctorName.trim()) return setError('Enter the doctor’s name.');
    if (phoneRequired && !item.patientPhone.trim())
      return setError('Enter the patient’s phone number.');
    const form = new FormData();
    form.append('file', file);
    Object.entries(item).forEach(([key, val]) => form.append(key, val.trim()));
    setBusy(true);
    try {
      onDone(await upload(form));
      setFile(null);
      setItem((previous) => ({ ...previous, doctorName: '', doctorReg: '' }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rx-box" onKeyDown={noEnter}>
      <label className="rx-drop">
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={pick}
          data-testid="rx-file"
        />
        {file ? (
          <span className="rx-thumb">
            {preview ? <img src={preview} alt="" /> : <Icon name="tag" />}
            <span>
              <b>{file.name}</b>
              <br />
              <span className="muted small">
                {(file.size / 1024).toFixed(0)} KB · tap to change
              </span>
            </span>
          </span>
        ) : (
          <>
            <Icon name="upload" />
            <b>Add a photo or PDF of the prescription</b>
            <span className="muted small">
              Take a clear photo of the whole page. JPG, PNG, WebP or PDF, up to {MAX_MB} MB.
            </span>
          </>
        )}
      </label>
      <div className="rx-two">
        <Field
          label="Patient name"
          value={item.patientName}
          maxLength={100}
          onChange={(event) => set({ patientName: event.target.value })}
          icon={false}
        />
        <Field
          label="Patient phone"
          optional={!phoneRequired}
          value={item.patientPhone}
          phone
          maxLength={20}
          onChange={(event) => set({ patientPhone: event.target.value })}
          icon={false}
        />
        <Field
          label="Doctor name"
          value={item.doctorName}
          maxLength={100}
          onChange={(event) => set({ doctorName: event.target.value })}
          icon={false}
        />
        <Field
          label="Doctor registration no."
          optional
          value={item.doctorReg}
          maxLength={40}
          onChange={(event) => set({ doctorReg: event.target.value })}
          icon={false}
        />
      </div>
      {children}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div>
        <Button type="button" loading={busy} onClick={send}>
          {label}
        </Button>
      </div>
    </div>
  );
}
