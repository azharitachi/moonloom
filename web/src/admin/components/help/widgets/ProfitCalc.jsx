import { useState } from 'react';
import { formatPrice } from '../../../../shared/lib/format.js';
import { LIMITS as limits } from '../../../../shared/lib/limits.js';
import Field from '../../../../shared/components/ui/Field.jsx';

// What-if calculator: price, cost and a sale in, profit and margin out; plus the price that gives a target margin.
export default function ProfitCalc() {
  const [price, setPrice] = useState('50000');
  const [cost, setCost] = useState('42000');
  const [off, setOff] = useState('10');
  const [target, setTarget] = useState('20');
  const item = Number(price) || 0;
  const entry = Number(cost) || 0;
  const min = Math.min(95, Math.max(0, Number(off) || 0));
  const currentMin = Math.min(90, Math.max(0, Number(target) || 0));
  const sale = Math.round((item * (100 - min)) / 100);
  const profit = sale - entry;
  const margin = sale > 0 ? (profit / sale) * 100 : 0;
  const needed = currentMin < 100 && entry ? Math.ceil(entry / (1 - currentMin / 100)) : 0;
  return (
    <div className="wk-widget" role="group" aria-label="Profit calculator">
      <strong>Profit calculator</strong>
      <div className="wk-grid">
        <Field
          label="Selling price"
          type="number"
          min="0"
          max={limits.price}
          prefix="Rs."
          value={price}
          onChange={(event) => setPrice(event.target.value)}
        />
        <Field
          label="Purchase price"
          type="number"
          min="0"
          max={limits.price}
          prefix="Rs."
          value={cost}
          onChange={(event) => setCost(event.target.value)}
        />
        <Field
          label="Sale (percent off)"
          type="number"
          min="0"
          max="95"
          suffix="%"
          value={off}
          onChange={(event) => setOff(event.target.value)}
        />
        <Field
          label="Margin you want"
          type="number"
          min="0"
          max="90"
          suffix="%"
          value={target}
          onChange={(event) => setTarget(event.target.value)}
        />
      </div>
      <dl className="wk-out" aria-live="polite">
        <div>
          <dt>Customer pays</dt>
          <dd>{formatPrice(sale)}</dd>
        </div>
        <div className={profit < 0 ? 'bad' : ''}>
          <dt>Profit per item</dt>
          <dd>{formatPrice(profit)}</dd>
        </div>
        <div className={profit < 0 ? 'bad' : ''}>
          <dt>Margin</dt>
          <dd>{margin.toFixed(1)}%</dd>
        </div>
        <div>
          <dt>Price for a {currentMin}% margin</dt>
          <dd>{needed ? formatPrice(needed) : '–'}</dd>
        </div>
      </dl>
      {profit < 0 && (
        <p className="wk-warn">At this sale you would lose {formatPrice(-profit)} on every item.</p>
      )}
    </div>
  );
}
