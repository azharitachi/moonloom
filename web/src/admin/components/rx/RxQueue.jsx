import { useState } from 'react';
import { pharmacistApi } from '../../../shared/api/rxApi.js';
import DataTable from '../DataTable.jsx';
import Toolbar from '../ui/Toolbar.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../../shared/components/ui/Confirm.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import { ErrorMessage, TableSkeleton } from '../../../shared/components/ui/Feedback.jsx';
import InfiniteSentinel from '../../../shared/components/ui/InfiniteSentinel.jsx';
import useTabParam from '../../../shared/hooks/useTabParam.js';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { useDebounce } from '../../../shared/hooks/useDebounce.js';
import { useInfiniteList } from '../../../shared/hooks/useInfiniteList.js';
import { formatDate, formatDateTime } from '../../../shared/lib/format.js';
import { RxChip } from '../../../shared/components/rx/RxStatus.jsx';
import RxFile from './RxFile.jsx';

const DAY_LABEL = { 30: '30 days', 90: '3 months', 180: '6 months', 365: '1 year' };

// The pharmacist's queue: waiting, approved and rejected prescriptions, with the picture and the order beside it.
export default function RxQueue({ validDays = [30, 90, 180, 365], defaultDays = 180 }) {
  const [status, setStatus] = useTabParam(['pending', 'approved', 'rejected'], 'status');
  const [query, setQuery] = useState('');
  const term = useDebounce(query.trim(), 300);
  const list = useInfiniteList(
    (page) => pharmacistApi.queue({ status, q: term || undefined, page, limit: 20 }),
    [status, term],
  );
  const { items, loading, error, more, loadMore, reload, first } = list;
  const counts = first?.counts || {};
  const [open, setOpen] = useState(null);
  const [problem, setProblem] = useState('');
  const show = async (row) => {
    setProblem('');
    try {
      setOpen((await pharmacistApi.detail(row.id)).prescription);
    } catch (failure) {
      setProblem(failure.message);
    }
  };
  const done = () => {
    setOpen(null);
    reload();
  };

  const cols = [
    { key: 'patient_name', label: 'Patient', primary: true },
    {
      key: 'doctor_name',
      label: 'Doctor',
      render: (item) => (
        <>
          Dr {item.doctor_name}
          {item.doctor_reg ? <span className="muted"> ({item.doctor_reg})</span> : null}
        </>
      ),
    },
    { key: 'orders', label: 'Order', render: (item) => item.orders.join(', ') },
    { key: 'created_at', label: 'Sent', render: (item) => formatDateTime(item.created_at) },
    {
      key: 'status',
      label: 'Status',
      align: 'right',
      render: (item) => <RxChip status={item.status} />,
    },
  ];

  return (
    <div className="rx-desk">
      <Toolbar
        value={query}
        onSearch={setQuery}
        placeholder="Search patient, doctor or order number…"
        searchTestId="rx-queue-search"
      >
        <Segmented
          value={status}
          onChange={setStatus}
          options={[
            { value: 'pending', label: `Waiting${counts.pending ? ` (${counts.pending})` : ''}` },
            { value: 'approved', label: 'Approved' },
            { value: 'rejected', label: 'Rejected' },
          ]}
        />
      </Toolbar>
      <ErrorMessage message={error || problem} />
      {loading && !items.length ? (
        <TableSkeleton />
      ) : (
        <div data-testid="rx-queue">
          <DataTable
            columns={cols}
            rows={items}
            onRowClick={show}
            rowTestId="rx-row"
            empty={{
              icon: 'check',
              title: status === 'pending' ? 'Nothing is waiting' : 'No prescriptions here',
              text:
                status === 'pending'
                  ? 'New prescriptions appear here as soon as shoppers place orders.'
                  : undefined,
            }}
          />
          <InfiniteSentinel more={more} loading={loading} onMore={loadMore} />
        </div>
      )}
      <RxReview
        rx={open}
        onClose={() => setOpen(null)}
        onDone={done}
        validDays={validDays}
        defaultDays={defaultDays}
      />
    </div>
  );
}

function RxReview({ rx, onClose, onDone, validDays, defaultDays }) {
  const [days, setDays] = useState(String(defaultDays));
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const confirm = useConfirm();
  const close = () => {
    setRejecting(false);
    setReason('');
    setError('');
    onClose();
  };

  const approve = async () => {
    const ok = await confirm({
      title: 'Approve this prescription?',
      text: `${rx.patient_name} can buy the prescription-only items on ${rx.orders.map((order) => order.order_number).join(', ')}. It stays valid for ${DAY_LABEL[days] || `${days} days`}.`,
      confirmLabel: 'Approve',
    });
    if (!ok) return;
    setBusy(true);
    setError('');
    try {
      await pharmacistApi.review(rx.id, { decision: 'approve', validDays: Number(days) });
      toast('Prescription approved');
      setRejecting(false);
      setReason('');
      onDone();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const reject = async () => {
    if (reason.trim().length < 3) {
      setError('Tell the shopper why, in a few words (at least 3 characters).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await pharmacistApi.review(rx.id, { decision: 'reject', reason: reason.trim() });
      toast('Prescription rejected');
      setRejecting(false);
      setReason('');
      onDone();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={!!rx}
      onClose={close}
      variant="drawer"
      title={rx ? `Prescription · ${rx.patient_name}` : ''}
      footer={
        rx?.status === 'pending' ? (
          rejecting ? (
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  setRejecting(false);
                  setError('');
                }}
              >
                Back
              </Button>
              <Button
                variant="danger"
                loading={busy}
                onClick={reject}
                data-testid="rx-reject-confirm"
              >
                Reject prescription
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="soft"
                onClick={() => {
                  setRejecting(true);
                  setError('');
                }}
                data-testid="rx-reject"
              >
                Reject
              </Button>
              <Button loading={busy} onClick={approve} data-testid="rx-approve">
                Approve
              </Button>
            </>
          )
        ) : null
      }
    >
      {rx && (
        <div className="stack" style={{ gap: 14 }}>
          <ErrorMessage message={error} />
          <RxFile id={rx.id} height={420} />
          <dl className="kv">
            <dt>Patient</dt>
            <dd>
              {rx.patient_name}
              {rx.patient_phone ? ` · ${rx.patient_phone}` : ''}
            </dd>
            <dt>Doctor</dt>
            <dd>
              Dr {rx.doctor_name}
              {rx.doctor_reg ? ` · Reg. ${rx.doctor_reg}` : ''}
            </dd>
            <dt>Uploaded</dt>
            <dd>
              {formatDateTime(rx.created_at)} · {rx.source === 'pos' ? 'at the till' : 'online'}
            </dd>
            <dt>Status</dt>
            <dd>
              <RxChip status={rx.status} />
              {rx.reviewer_name ? ` by ${rx.reviewer_name}` : ''}
            </dd>
            {rx.valid_until && (
              <>
                <dt>Valid until</dt>
                <dd>{formatDate(rx.valid_until)}</dd>
              </>
            )}
            {rx.reject_reason && (
              <>
                <dt>Reason</dt>
                <dd>{rx.reject_reason}</dd>
              </>
            )}
          </dl>
          {rx.orders.map((order) => (
            <div key={order.id} className="card" style={{ padding: 12 }}>
              <b>{order.order_number}</b>{' '}
              <span className="muted small">
                · {order.customer_name} · {order.phone}
              </span>
              <ul className="rx-items">
                {order.items.map((item, index) => (
                  <li key={index} className={item.rx ? 'flag' : ''}>
                    {item.qty} × {item.name}
                    {item.rx ? ' (prescription only)' : ''}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {rx.status === 'pending' && !rejecting && (
            <Select
              label="Valid for"
              value={days}
              onChange={setDays}
              options={validDays.map((validDay) => ({
                value: String(validDay),
                label: DAY_LABEL[validDay] || `${validDay} days`,
              }))}
            />
          )}
          {rx.status === 'pending' && rejecting && (
            <Field
              label="Reason for the shopper"
              hint="They see this, and can upload a new prescription."
              value={reason}
              maxLength={300}
              onChange={(event) => setReason(event.target.value)}
              icon={false}
              data-testid="rx-reason"
              autoFocus
            />
          )}
          {rx.status === 'pending' && (
            <Callout tone="info" title="Orders are on hold">
              The order is not confirmed or shipped until you approve. Stock stays reserved
              meanwhile.
            </Callout>
          )}
        </div>
      )}
    </Sheet>
  );
}
