import { useEffect, useState } from 'react';
import { posApi } from '../../api/posApi.js';
import Callout from '../../../shared/components/ui/Callout.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import RxUploadForm from '../../../shared/components/rx/RxUploadForm.jsx';
import { formatDate } from '../../../shared/lib/format.js';
import '../../../shared/components/rx/rx.css';

// At the till: pick a saved prescription (patient name or phone), or photograph a new one.
// onPick({ id, patient_name, doctor_name, status }) – a new photo is "pending" and needs the manager PIN when the sale is paid.
export default function PosRx({ open, onClose, products, onPick }) {
  const [mode, setMode] = useState('saved');
  const [query, setQuery] = useState('');
  const [found, setFound] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open || mode !== 'saved') return undefined;
    if (query.trim().length < 2) {
      setFound(null);
      return undefined;
    }
    let live = true;
    const currentSetTimeout = setTimeout(
      () =>
        posApi
          .rxSaved(query.trim())
          .then((result) => live && (setFound(result.items), setError('')))
          .catch((failure) => live && setError(failure.message)),
      220,
    );
    return () => {
      live = false;
      clearTimeout(currentSetTimeout);
    };
  }, [query, mode, open]);

  return (
    <Sheet open={open} onClose={onClose} variant="drawer" title="Prescription">
      <div className="stack" style={{ gap: 14 }}>
        <p className="muted" style={{ margin: 0 }}>
          {products?.length ? (
            <>
              <b>{products.join(', ')}</b> needs a prescription.
            </>
          ) : (
            'This sale needs a prescription.'
          )}
        </p>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'saved', label: 'Saved prescription' },
            { value: 'new', label: 'Take a photo' },
          ]}
        />
        {mode === 'saved' ? (
          <div className="stack" style={{ gap: 10 }}>
            <Field
              label="Patient name or phone"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              icon={false}
              data-testid="rx-search"
              autoFocus
            />
            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
            {found && !found.length && (
              <p className="muted" data-testid="rx-none">
                No approved prescription found. It may have expired, so take a new photo.
              </p>
            )}
            {found?.map((item) => (
              <button
                key={item.id}
                type="button"
                className="rx-row"
                data-testid="rx-saved"
                onClick={() =>
                  onPick({
                    id: item.id,
                    patient_name: item.patient_name,
                    doctor_name: item.doctor_name,
                    status: 'approved',
                  })
                }
              >
                <b>{item.patient_name}</b>
                <span className="muted small">
                  Dr {item.doctor_name} · valid until {formatDate(item.valid_until)}
                  {item.patient_phone ? ` · ${item.patient_phone}` : ''}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <>
            <Callout tone="info" title="The pharmacist on duty checks it">
              After the photo, the manager types their PIN when you take payment to confirm the
              pharmacist checked it.
            </Callout>
            <RxUploadForm
              upload={posApi.rxUpload}
              label="Use this prescription"
              onDone={(up) =>
                onPick({
                  id: up.id,
                  patient_name: up.patient_name,
                  doctor_name: up.doctor_name,
                  status: 'pending',
                })
              }
            />
          </>
        )}
      </div>
    </Sheet>
  );
}
