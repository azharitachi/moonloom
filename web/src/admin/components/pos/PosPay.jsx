import { useMemo, useState } from 'react';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import { formatPrice } from '../../../shared/lib/format.js';

const METHODS = [
  { value: 'cash', label: 'Cash', icon: 'cash' },
  { value: 'card', label: 'Card', icon: 'bank' },
  { value: 'wallet', label: 'Wallet', icon: 'phone' },
];
const num = (value) => Math.max(0, Math.floor(Number(value) || 0));
// notes people really hand over: the next round figures above the bill
const notes = (total) =>
  [
    ...new Set(
      [500, 1000, 5000, 10000]
        .map((item) => Math.ceil(total / item) * item)
        .filter((item) => item > total),
    ),
  ].slice(0, 3);

// Taking the money. Simple: one method (cash gives change). "Split" lets the customer mix cash, card and wallet.
export default function PosPay({
  open,
  onClose,
  total,
  needsPin,
  pinText = 'This discount is above your limit. Ask the manager to type their PIN.',
  busy,
  error,
  onPay,
}) {
  const [split, setSplit] = useState(false);
  const [method, setMethod] = useState('cash');
  const [cashIn, setCashIn] = useState('');
  const [ref, setRef] = useState('');
  const [rows, setRows] = useState([
    { method: 'card', amount: '', reference: '' },
    { method: 'cash', amount: '', reference: '' },
  ]);
  const [pin, setPin] = useState('');

  const lines = useMemo(
    () =>
      split
        ? rows
        : method === 'cash'
          ? [{ method: 'cash', amount: cashIn }]
          : [{ method, amount: String(total), reference: ref }],
    [split, rows, method, cashIn, total, ref],
  );
  const calc = useMemo(() => {
    const other = lines
      .filter((line) => line.method !== 'cash')
      .reduce((currentTotal, line) => currentTotal + num(line.amount), 0);
    const cash = lines
      .filter((line) => line.method === 'cash')
      .reduce((currentTotal, line) => currentTotal + num(line.amount), 0);
    const due = total - other;
    return {
      other,
      cash,
      due,
      change: Math.max(0, cash - due),
      short: Math.max(0, due - cash),
      tooMuch: other > total,
    };
  }, [lines, total]);
  const ok = !calc.tooMuch && calc.short === 0 && (!needsPin || pin.trim().length >= 4);
  const setRow = (index, patch) =>
    setRows((previousRows) =>
      previousRows.map((item, position) => (position === index ? { ...item, ...patch } : item)),
    );
  const submit = () =>
    onPay({
      payments: lines
        .map((line) => ({
          method: line.method,
          amount: num(line.amount),
          reference: (line.reference || '').trim() || undefined,
        }))
        .filter((item) => item.amount > 0),
      managerPin: needsPin ? pin : undefined,
    });
  const fillRest = (index) =>
    setRows((previousRows) =>
      previousRows.map((item, position) =>
        position === index
          ? {
              ...item,
              amount: String(
                Math.max(
                  0,
                  total -
                    previousRows
                      .filter((_, offset) => offset !== index)
                      .reduce((currentTotal, entry) => currentTotal + num(entry.amount), 0),
                ),
              ),
            }
          : item,
      ),
    );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="drawer"
      title="Take payment"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Back
          </Button>
          <Button data-testid="pos-confirm-pay" disabled={!ok} loading={busy} onClick={submit}>
            Complete sale · {formatPrice(total)}
          </Button>
        </>
      }
    >
      <div className="pay-total">
        <small>Amount due</small>
        <b data-testid="pay-total">{formatPrice(total)}</b>
      </div>
      {needsPin && (
        <Callout tone="warn" title="Manager approval">
          {pinText}
        </Callout>
      )}
      {needsPin && (
        <Field
          label="Manager PIN"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          value={pin}
          onChange={(event) => setPin(event.target.value)}
          data-testid="pay-pin"
        />
      )}

      {!split ? (
        <>
          <div className="pay-methods" role="group" aria-label="Payment method">
            {METHODS.map((currentMethod) => (
              <button
                key={currentMethod.value}
                type="button"
                aria-pressed={method === currentMethod.value}
                onClick={() => setMethod(currentMethod.value)}
                data-testid={`method-${currentMethod.value}`}
              >
                <Icon name={currentMethod.icon} />
                {currentMethod.label}
              </button>
            ))}
          </div>
          {method === 'cash' ? (
            <>
              <div style={{ marginTop: 14 }}>
                <Field
                  label="Cash received"
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={cashIn}
                  onChange={(event) => setCashIn(event.target.value)}
                  prefix="Rs."
                  data-testid="pay-amount-0"
                  data-autofocus=""
                />
              </div>
              <div className="pay-quick">
                <button
                  type="button"
                  className="primary"
                  onClick={() => setCashIn(String(total))}
                  data-testid="pay-exact"
                >
                  Exact
                </button>
                {notes(total).map((item) => (
                  <button key={item} type="button" onClick={() => setCashIn(String(item))}>
                    {formatPrice(item)}
                  </button>
                ))}
              </div>
              <div
                className={`pay-change${calc.short > 0 || calc.tooMuch ? ' short' : cashIn === '' ? ' none' : ''}`}
              >
                <span>{calc.short > 0 && cashIn !== '' ? 'Still to pay' : 'Change to give'}</span>
                <b data-testid="pay-change">
                  {formatPrice(calc.short > 0 && cashIn !== '' ? calc.short : calc.change)}
                </b>
              </div>
            </>
          ) : (
            <div style={{ marginTop: 14 }}>
              <Field
                label={`${method === 'card' ? 'Card' : 'Wallet'} reference`}
                optional
                value={ref}
                onChange={(event) => setRef(event.target.value)}
                maxLength={60}
                hint="Approval code or transaction id, if you want it on the receipt"
              />
            </div>
          )}
          <button
            type="button"
            className="pay-link"
            onClick={() => {
              setSplit(true);
            }}
            data-testid="pay-split"
          >
            Split between cash, card and wallet
          </button>
        </>
      ) : (
        <>
          {rows.map((row, index) => (
            <div key={index} className="pay-row">
              <Select
                label="Method"
                value={row.method}
                onChange={(value) => setRow(index, { method: value })}
                options={METHODS.map(({ value, label }) => ({ value, label }))}
              />
              <Field
                label={row.method === 'cash' ? 'Cash received' : 'Amount'}
                type="number"
                min="0"
                inputMode="numeric"
                value={row.amount}
                onChange={(event) => setRow(index, { amount: event.target.value })}
                data-testid={`pay-amount-${index}`}
              />
              <Button variant="ghost" size="sm" onClick={() => fillRest(index)}>
                Rest
              </Button>
            </div>
          ))}
          {rows.length < 4 && (
            <button
              type="button"
              className="pay-link"
              onClick={() =>
                setRows((previousRows) => [
                  ...previousRows,
                  { method: 'wallet', amount: '', reference: '' },
                ])
              }
            >
              Add another payment
            </button>
          )}
          <div className={`pay-change${calc.short > 0 || calc.tooMuch ? ' short' : ''}`}>
            <span>
              {calc.tooMuch
                ? 'Card and wallet are more than the bill'
                : calc.short > 0
                  ? 'Still to pay'
                  : 'Change to give'}
            </span>
            <b data-testid="pay-change">
              {formatPrice(calc.tooMuch ? 0 : calc.short > 0 ? calc.short : calc.change)}
            </b>
          </div>
          <button type="button" className="pay-link" onClick={() => setSplit(false)}>
            Back to one payment method
          </button>
        </>
      )}
      <ErrorMessage message={error} />
    </Sheet>
  );
}
