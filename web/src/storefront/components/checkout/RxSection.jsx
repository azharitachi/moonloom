import { useEffect, useMemo, useState } from 'react';
import { rxApi } from '../../../shared/api/rxApi.js';
import { useAuth } from '../../../shared/context/AuthContext.jsx';
import { useSettings } from '../../../shared/hooks/useSettings.js';
import { formatDate } from '../../../shared/lib/format.js';
import RxUploadForm from '../../../shared/components/rx/RxUploadForm.jsx';
import '../../../shared/components/rx/rx.css';

// Checkout step for carts with prescription-only items. Reports { required, refs } up so the order can carry them.
// refs: [{ id, token }]; saved (already approved) prescriptions are picked, new ones are uploaded here.
export default function RxSection({ items, onState }) {
  const { rx: enabled } = useSettings();
  const { user } = useAuth();
  const [check, setCheck] = useState({ required: false, products: [] });
  const [saved, setSaved] = useState([]);
  const [uploads, setUploads] = useState([]); // { id, token, patient_name, doctor_name }
  const [pick, setPick] = useState(''); // chosen saved id, or an uploaded id
  const ids = useMemo(() => items.map((item) => item.variantId).join(','), [items]);

  useEffect(() => {
    if (!enabled) {
      setCheck({ required: false, products: [] });
      return;
    }
    let gone = false;
    rxApi
      .check(items.map((item) => ({ variantId: item.variantId })))
      .then((result) => !gone && setCheck(result))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [ids, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!enabled || !user || !check.required) {
      setSaved([]);
      return;
    }
    rxApi
      .mine()
      .then((result) => setSaved(result.items))
      .catch(() => setSaved([]));
  }, [enabled, user?.id, check.required]); // eslint-disable-line react-hooks/exhaustive-deps

  const chosen = [...saved, ...uploads].find((item) => item.id === pick);
  useEffect(() => {
    onState({
      required: check.required,
      refs: chosen ? [{ id: chosen.id, ...(chosen.token ? { token: chosen.token } : {}) }] : [],
    });
  }, [check.required, chosen?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!enabled || !check.required) return null;
  const added = (up) => {
    setUploads((previousUploads) => [up, ...previousUploads]);
    setPick(up.id);
  };
  function Row({ p: item, note }) {
    return (
      <label className={`rx-pick${pick === item.id ? ' on' : ''}`}>
        <input
          type="radio"
          name="rx-pick"
          checked={pick === item.id}
          onChange={() => setPick(item.id)}
        />
        <span>
          <b>{item.patient_name}</b> · Dr {item.doctor_name}
          <br />
          <span className="muted small">{note}</span>
        </span>
      </label>
    );
  }
  return (
    <section className="card stack rx-box" id="rx-section" data-testid="rx-section">
      <h2 className="card-title" style={{ marginBottom: 0 }}>
        Prescription
      </h2>
      <p className="muted" style={{ margin: 0 }}>
        {check.products.length === 1 ? (
          <b>{check.products[0]}</b>
        ) : (
          <b>{check.products.join(', ')}</b>
        )}{' '}
        {check.products.length === 1 ? 'needs' : 'need'} a doctor’s prescription. A pharmacist
        checks it, and we hold your order until it is approved.
      </p>
      {(saved.length > 0 || uploads.length > 0) && (
        <div className="rx-saved" role="radiogroup" aria-label="Choose a prescription">
          {saved.map((item) => (
            <Row
              key={item.id}
              p={item}
              note={`Approved · valid until ${formatDate(item.valid_until)}`}
            />
          ))}
          {uploads.map((upload) => (
            <Row key={upload.id} p={upload} note="Just uploaded · a pharmacist will check it" />
          ))}
        </div>
      )}
      <details open={!saved.length && !uploads.length}>
        <summary style={{ cursor: 'pointer', fontWeight: 600, marginBottom: 10 }}>
          {saved.length || uploads.length
            ? 'Upload a different prescription'
            : 'Upload your prescription'}
        </summary>
        <RxUploadForm
          onDone={added}
          defaults={{ patientName: user?.name || '', patientPhone: user?.phone || '' }}
        />
      </details>
    </section>
  );
}
