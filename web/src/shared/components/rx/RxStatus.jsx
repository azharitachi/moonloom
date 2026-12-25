import { useState } from 'react';
import { rxApi } from '../../api/rxApi.js';
import { formatDate } from '../../lib/format.js';
import { useToast } from '../ui/Toast.jsx';
import Sheet from '../ui/Sheet.jsx';
import RxUploadForm from './RxUploadForm.jsx';
import './rx.css';

const WORDS = {
  pending: 'Prescription under review',
  approved: 'Prescription approved',
  rejected: 'Prescription rejected',
};
export function RxChip({ status }) {
  return (
    <span className={`rx-chip ${status}`} data-testid="rx-chip">
      {WORDS[status] || status}
    </span>
  );
}

// On an order page (success, account, tracking): where the prescription stands, and a way to send a new one after a rejection.
// order: { order_number, rx: { status, prescriptions[] }, ... }; phone: guests prove the order with the phone number they used.
export default function RxStatus({ order, phone, onChanged, readOnly }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const rx = order?.rx;
  if (!rx) return null;
  const list = rx.prescriptions || [];
  const rejected = list.filter((item) => item.status === 'rejected');
  const attach = async (up) => {
    try {
      await rxApi.attach({
        orderNumber: order.order_number,
        phone: phone || undefined,
        prescription: { id: up.id, token: up.token },
      });
      toast('Prescription sent for review');
      setOpen(false);
      onChanged?.();
    } catch (error) {
      toast(error.message);
    }
  };
  return (
    <section className="card stack rx-box" aria-label="Prescription">
      <div className="row between" style={{ alignItems: 'center' }}>
        <h3 className="card-title" style={{ margin: 0 }}>
          Prescription
        </h3>
        <RxChip status={rx.status} />
      </div>
      {!readOnly && rx.status === 'pending' && (
        <p className="muted">
          A pharmacist is checking your prescription. We hold your order until it is approved.
        </p>
      )}
      {!readOnly && rx.status === 'approved' && (
        <p className="muted">Approved. Your order can now be confirmed.</p>
      )}
      {!readOnly && rx.status === 'rejected' && (
        <p className="muted">
          The pharmacist could not approve it. Upload a new prescription and we will review it
          again.
        </p>
      )}
      {list.map((item) => (
        <div key={item.id} className="small">
          <b>{item.patient_name}</b> · Dr {item.doctor_name} · {formatDate(item.created_at)}{' '}
          <RxChip status={item.status} />
          {item.reject_reason && (
            <div className="field-error" style={{ marginTop: 4 }}>
              Reason: {item.reject_reason}
            </div>
          )}
          {item.valid_until && item.status === 'approved' && (
            <div className="muted">Valid until {formatDate(item.valid_until)}</div>
          )}
        </div>
      ))}
      {!readOnly && rx.status === 'rejected' && (
        <div>
          <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
            Upload a new prescription
          </button>
        </div>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Upload a new prescription"
        variant="drawer"
      >
        {rejected[0] && (
          <p className="muted" style={{ marginTop: 0 }}>
            Last time: {rejected[0].reject_reason}
          </p>
        )}
        <RxUploadForm
          label="Send for review"
          defaults={{ patientName: rejected[0]?.patient_name }}
          onDone={attach}
        />
      </Sheet>
    </section>
  );
}
