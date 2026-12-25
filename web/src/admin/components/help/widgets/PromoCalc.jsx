import { useState } from 'react';
import { formatPrice } from '../../../../shared/lib/format.js';
import { LIMITS as limits } from '../../../../shared/lib/limits.js';
import Field from '../../../../shared/components/ui/Field.jsx';
import Segmented from '../../../../shared/components/ui/Segmented.jsx';

// Preview of the price after a promotion. Mirrors the shop rules: the best single item offer wins; bundles are a set discount.
export default function PromoCalc() {
  const [kind, setKind] = useState('compare');
  const [price, setPrice] = useState('10000');
  const [value, setValue] = useState('20');
  const [candidate, setCandidate] = useState('1500');
  const [other, setOther] = useState('8000');
  const [set, setSet] = useState('15');
  const item = Number(price) || 0;
  const object = Number(other) || 0;
  const pct = Math.min(95, Number(value) || 0);
  const amt = Number(candidate) || 0;
  const viaPct = Math.round((item * (100 - pct)) / 100);
  const viaAmt = Math.max(0, item - amt);
  const best = Math.min(viaPct, viaAmt);
  const sp = Math.min(95, Number(set) || 0);
  const bundle = Math.round(((item + object) * (100 - sp)) / 100);
  return (
    <div className="wk-widget" role="group" aria-label="Promotion preview">
      <strong>Price preview</strong>
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: 'compare', label: 'Two offers on one item' },
          { value: 'bundle', label: 'Bundle of two' },
        ]}
      />
      {kind === 'compare' ? (
        <>
          <div className="wk-grid">
            <Field
              label="Item price"
              type="number"
              min="0"
              max={limits.price}
              prefix="Rs."
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
            <Field
              label="Offer 1: percent off"
              type="number"
              min="0"
              max="95"
              suffix="%"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
            <Field
              label="Offer 2: Rs. off"
              type="number"
              min="0"
              max={limits.price}
              prefix="Rs."
              value={candidate}
              onChange={(event) => setCandidate(event.target.value)}
            />
          </div>
          <dl className="wk-out" aria-live="polite">
            <div>
              <dt>Offer 1 alone</dt>
              <dd>{formatPrice(viaPct)}</dd>
            </div>
            <div>
              <dt>Offer 2 alone</dt>
              <dd>{formatPrice(viaAmt)}</dd>
            </div>
            <div className="good">
              <dt>Customer pays (best one)</dt>
              <dd>{formatPrice(best)}</dd>
            </div>
          </dl>
        </>
      ) : (
        <>
          <div className="wk-grid">
            <Field
              label="Item 1 price"
              type="number"
              min="0"
              max={limits.price}
              prefix="Rs."
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
            <Field
              label="Item 2 price"
              type="number"
              min="0"
              max={limits.price}
              prefix="Rs."
              value={other}
              onChange={(event) => setOther(event.target.value)}
            />
            <Field
              label="Percent off the set"
              type="number"
              min="0"
              max="95"
              suffix="%"
              value={set}
              onChange={(event) => setSet(event.target.value)}
            />
          </div>
          <dl className="wk-out" aria-live="polite">
            <div>
              <dt>Separately</dt>
              <dd>{formatPrice(item + object)}</dd>
            </div>
            <div className="good">
              <dt>Bundle price</dt>
              <dd>{formatPrice(bundle)}</dd>
            </div>
            <div>
              <dt>Customer saves</dt>
              <dd>{formatPrice(item + object - bundle)}</dd>
            </div>
          </dl>
        </>
      )}
    </div>
  );
}
