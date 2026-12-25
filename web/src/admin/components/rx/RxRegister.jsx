import { useEffect, useState } from 'react';
import { pharmacistApi } from '../../../shared/api/rxApi.js';
import DataTable from '../DataTable.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import { ErrorMessage, PageSkeleton } from '../../../shared/components/ui/Feedback.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { formatDateTime } from '../../../shared/lib/format.js';
import { isoDate } from '../../lib/dates.js';

const today = () => {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return isoDate(date);
};
const csvCell = (item) => {
  const text = String(item ?? '');
  return /[",\n]/.test(text) || /^[=+\-@]/.test(text)
    ? `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`
    : text;
};

// The prescription register: every prescription-only item sold on an approved prescription, to print or save.
export default function RxRegister() {
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setError('');
    pharmacistApi
      .register({ from, to, tz: -new Date().getTimezoneOffset() })
      .then(setResult)
      .catch((failure) => {
        setResult(null);
        setError(failure.message);
      });
  }, [from, to]);
  const rows = (result?.rows || []).map((row, index) => ({ ...row, id: index }));
  const csv = () => {
    const head = [
      'Date',
      'Order',
      'Where',
      'Patient',
      'Phone',
      'Doctor',
      'Doctor reg. no.',
      'Approved by',
      'Item',
      'Qty',
    ];
    const lines = [
      head,
      ...rows.map((row) => [
        row.sold_at,
        row.order_number,
        row.channel,
        row.patient_name,
        row.patient_phone,
        row.doctor_name,
        row.doctor_reg,
        row.approved_by,
        row.item,
        row.qty,
      ]),
    ];
    const url = URL.createObjectURL(
      new Blob([lines.map((line) => line.map(csvCell).join(',')).join('\n')], { type: 'text/csv' }),
    );
    const element = document.createElement('a');
    element.href = url;
    element.download = `prescription-register-${from}-to-${to}.csv`;
    element.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="rx-desk">
      <div className="row rx-noprint" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
        <Field
          label="From"
          type="date"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        />
        <Field label="To" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        <Button
          variant="soft"
          onClick={() => window.print()}
          disabled={!rows.length}
          data-testid="rx-print"
        >
          Print
        </Button>
        <Button variant="soft" onClick={csv} disabled={!rows.length} data-testid="rx-csv">
          Save as CSV
        </Button>
      </div>
      <ErrorMessage message={error} />
      {!result ? (
        !error && <PageSkeleton />
      ) : (
        <>
          <h3 style={{ margin: 0 }}>
            Prescription register ·{' '}
            {result.from === result.to ? result.from : `${result.from} to ${result.to}`}
          </h3>
          <div data-testid="rx-register">
            <DataTable
              rows={rows}
              empty="No prescription-only items were sold in this period."
              columns={[
                {
                  key: 'sold_at',
                  label: 'Date',
                  primary: true,
                  render: (item) => formatDateTime(item.sold_at),
                },
                {
                  key: 'order_number',
                  label: 'Order',
                  render: (item) => (
                    <>
                      {item.order_number}
                      <br />
                      <span className="muted">{item.channel}</span>
                    </>
                  ),
                },
                {
                  key: 'patient_name',
                  label: 'Patient',
                  render: (item) => (
                    <>
                      {item.patient_name}
                      {item.patient_phone ? (
                        <>
                          <br />
                          <span className="muted">{item.patient_phone}</span>
                        </>
                      ) : null}
                    </>
                  ),
                },
                {
                  key: 'doctor_name',
                  label: 'Doctor',
                  render: (item) => (
                    <>
                      Dr {item.doctor_name}
                      {item.doctor_reg ? (
                        <>
                          <br />
                          <span className="muted">{item.doctor_reg}</span>
                        </>
                      ) : null}
                    </>
                  ),
                },
                { key: 'item', label: 'Item' },
                { key: 'qty', label: 'Qty', align: 'right' },
                { key: 'approved_by', label: 'Approved by' },
              ]}
            />
          </div>
        </>
      )}
    </div>
  );
}
