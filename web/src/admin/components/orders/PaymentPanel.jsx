import { useEffect, useState } from 'react';
import { adminApi, fetchProofFile } from '../../api/adminApi.js';
import { formatDateTime, formatPrice } from '../../../shared/lib/format.js';
import { PAY_LABEL, PAY_TONE } from '../../../shared/lib/courier.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Badge from '../ui/Badge.jsx';
import { useConfirm } from '../../../shared/components/ui/Confirm.jsx';

// A receipt picture or PDF, opened with the admin sign-in.
function Receipt({ orderId, proof }) {
  const [file, setFile] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let url;
    fetchProofFile(orderId, proof.id)
      .then((item) => {
        url = item.url;
        setFile(item);
      })
      .catch(() => setFailed(true));
    return () => url && URL.revokeObjectURL(url);
  }, [orderId, proof.id]);
  if (failed) return <span className="muted">The receipt could not be opened.</span>;
  if (!file) return <span className="muted">Opening receipt…</span>;
  if (file.type === 'application/pdf')
    return (
      <a href={file.url} target="_blank" rel="noreferrer" data-testid="proof-pdf">
        Open the PDF receipt
      </a>
    );
  return (
    <a href={file.url} target="_blank" rel="noreferrer">
      <img
        src={file.url}
        alt="Payment receipt"
        data-testid="proof-image"
        style={{
          maxWidth: '100%',
          maxHeight: 280,
          borderRadius: 8,
          border: '1px solid var(--line, #ddd)',
        }}
      />
    </a>
  );
}

// Payment of an open order: for bank transfer, the receipts the shopper sent and the "mark as paid" step.
export default function PaymentPanel({ order, busy, act }) {
  const pay = order.payment;
  const confirm = useConfirm();
  const [rejecting, setRejecting] = useState(null); // proof id
  const [reason, setReason] = useState('');
  if (!pay || order.fulfilment?.method === 'walkin') return null;
  const bank = order.payment_method === 'bank_transfer';
  const online = order.payment_method === 'jazzcash';
  const cancelled = ['cancelled', 'returned'].includes(order.status);
  const open = pay.proofs.filter((proof) => proof.status === 'submitted');
  const markPaid = async (proofId) => {
    if (
      !(await confirm({
        title: `Mark ${order.order_number} as paid?`,
        text: `You confirm that ${formatPrice(order.total)} reached your ${online ? 'JazzCash account' : 'bank account'}. The order can then be sent.`,
        confirmLabel: 'Mark as paid',
      }))
    )
      return;
    act(() => adminApi.orders.markPaid(order.id, { proofId }), 'Marked as paid').catch(() => {});
  };
  return (
    <div className="card stack" style={{ gap: 10 }} data-testid="payment-panel">
      <div className="row between">
        <strong>Payment</strong>
        <Badge tone={PAY_TONE[pay.status]}>
          <span data-testid="payment-status">{PAY_LABEL[pay.status]}</span>
        </Badge>
      </div>
      {pay.status === 'paid' && (
        <p className="muted" style={{ margin: 0 }}>
          {formatPrice(pay.amount)} ·{' '}
          {
            {
              proof: 'receipt accepted',
              manual: 'confirmed by you',
              cod: 'cash collected by the courier',
              jazzcash: 'paid on JazzCash',
            }[pay.via]
          }{' '}
          · {formatDateTime(pay.paid_at)}
          {pay.note ? ` · ${pay.note}` : ''}
        </p>
      )}
      {pay.status === 'cod' && (
        <p className="muted" style={{ margin: 0 }}>
          The customer pays {formatPrice(order.total)} when the parcel arrives. It becomes paid when
          the courier delivers it.
        </p>
      )}
      {bank && pay.status !== 'paid' && pay.proofs.length === 0 && (
        <p className="muted" style={{ margin: 0 }}>
          No receipt yet. The customer can send one from the order page. This order cannot be sent
          until it is marked as paid.
        </p>
      )}
      {online && pay.status !== 'paid' && !cancelled && (
        <div className="stack" style={{ gap: 8 }} data-testid="jazzcash-waiting">
          <p className="muted" style={{ margin: 0 }}>
            The customer pays on JazzCash. JazzCash tells us when the money arrives, and the order
            can be sent after that. If the customer says they paid and this still shows as waiting,
            check your JazzCash portal and mark it as paid yourself. If they sent a receipt, it
            appears below.
          </p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Button
              size="sm"
              variant="ghost"
              data-testid="jazzcash-mark-paid"
              onClick={() => markPaid(undefined)}
            >
              Mark as paid myself
            </Button>
          </div>
        </div>
      )}
      {pay.proofs.map((proof) => (
        <div key={proof.id} className="stack" style={{ gap: 6 }} data-testid="proof">
          <div className="row between">
            <span>
              Receipt of {formatDateTime(proof.created_at)}
              {proof.amount ? ` · says ${formatPrice(proof.amount)}` : ''}
              {proof.reference ? ` · ${proof.reference}` : ''}
            </span>
            <Badge tone={{ submitted: 'info', accepted: 'ok', rejected: 'danger' }[proof.status]}>
              {proof.status}
            </Badge>
          </div>
          <Receipt orderId={order.id} proof={proof} />
          {proof.status === 'rejected' && (
            <span className="muted">Refused: {proof.reject_reason}</span>
          )}
          {proof.status === 'submitted' && !cancelled && (
            <>
              {rejecting === proof.id ? (
                <div className="stack" style={{ gap: 8 }}>
                  <Field
                    label="Why is it refused?"
                    hint="The customer sees this and can send another receipt."
                    value={reason}
                    maxLength={300}
                    onChange={(event) => setReason(event.target.value)}
                    data-testid="proof-reason"
                  />
                  <div className="row" style={{ gap: 8 }}>
                    <Button
                      size="sm"
                      variant="danger"
                      loading={busy}
                      disabled={!reason.trim()}
                      onClick={() =>
                        act(
                          () =>
                            adminApi.orders.rejectProof(order.id, { proofId: proof.id, reason }),
                          'Receipt refused',
                        )
                          .then(() => {
                            setRejecting(null);
                            setReason('');
                          })
                          .catch(() => {})
                      }
                      data-testid="proof-reject-confirm"
                    >
                      Refuse receipt
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setRejecting(null)}>
                      Back
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="row" style={{ gap: 8 }}>
                  <Button
                    size="sm"
                    loading={busy}
                    onClick={() => markPaid(proof.id)}
                    data-testid="proof-accept"
                  >
                    Mark as paid
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setRejecting(proof.id)}
                    data-testid="proof-reject"
                  >
                    Refuse
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      ))}
      {bank && pay.status !== 'paid' && open.length === 0 && !cancelled && (
        <div className="row">
          <Button
            size="sm"
            variant="ghost"
            loading={busy}
            onClick={() => markPaid(undefined)}
            data-testid="mark-paid"
          >
            Mark as paid
          </Button>
        </div>
      )}
      {pay.status === 'paid' &&
        pay.via !== 'cod' &&
        !['shipped', 'delivered'].includes(order.status) &&
        !cancelled && (
          <div className="row">
            <Button
              size="sm"
              variant="ghost"
              loading={busy}
              onClick={() =>
                act(() => adminApi.orders.undoPaid(order.id), 'Payment removed').catch(() => {})
              }
              data-testid="undo-paid"
            >
              It did not arrive
            </Button>
          </div>
        )}
    </div>
  );
}
