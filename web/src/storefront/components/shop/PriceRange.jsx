import { useEffect, useRef, useState } from 'react';
import { formatNumber } from '../../../shared/lib/format.js';

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const stepFor = (max) => (max < 100 ? 1 : max < 1000 ? 10 : max < 10000 ? 50 : 100);

// The slider follows the shop's own prices: every gap between two neighbouring price cuts gets the same width, so the cheap
// end (where most products are) is not squeezed into a few pixels by one very expensive item.
function makeScale(buckets) {
  const knots = [...new Set(buckets.flatMap((bucket) => [bucket.min, bucket.max]))].sort(
    (first, second) => first - second,
  );
  const gaps = knots.length - 1;
  const toPos = (value) => {
    let index = 0;
    while (index < gaps - 1 && value > knots[index + 1]) index += 1;
    const span = knots[index + 1] - knots[index] || 1;
    return clamp((index + (value - knots[index]) / span) / gaps, 0, 1);
  };
  const toValue = (pos) => {
    const at = clamp(pos, 0, 1) * gaps;
    const index = Math.min(Math.floor(at), gaps - 1);
    return knots[index] + (at - index) * (knots[index + 1] - knots[index]);
  };
  return { toPos, toValue, ready: gaps >= 1 };
}

// One handle: a slider the keyboard, a mouse and a finger can all move.
function Thumb({ label, value, low, high, pos, onMove, onDone, step }) {
  const keys = {
    ArrowLeft: -step,
    ArrowDown: -step,
    ArrowRight: step,
    ArrowUp: step,
    PageDown: -step * 10,
    PageUp: step * 10,
  };
  return (
    <span
      className="range-thumb"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={low}
      aria-valuemax={high}
      aria-valuenow={value}
      aria-valuetext={formatNumber(value)}
      style={{ left: `${pos * 100}%` }}
      onKeyDown={(event) => {
        const jump = event.key === 'Home' ? low : event.key === 'End' ? high : null;
        if (jump === null && !(event.key in keys)) return;
        event.preventDefault();
        onMove(jump === null ? clamp(value + keys[event.key], low, high) : jump);
        onDone();
      }}
    />
  );
}

// Price filter: a two-handle slider with the two prices above it as editable numbers (typing stays possible for exact values).
export default function PriceRange({ facet, params, onPrice }) {
  const scale = makeScale(facet.buckets);
  const step = stepFor(facet.max);
  const curMin = Number(params.get('minPrice')) || facet.min;
  const curMax = Number(params.get('maxPrice')) || facet.max;
  const [range, setRange] = useState([curMin, curMax]);
  const [typed, setTyped] = useState(null); // the number being typed: [which, text]
  const track = useRef(null);
  const latest = useRef(range);
  const timer = useRef(0);
  latest.current = range;
  useEffect(() => setRange([curMin, curMax]), [curMin, curMax]);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!scale.ready || facet.max <= facet.min) return null;

  const [lo, hi] = range;
  const round = (value) => clamp(Math.round(value / step) * step, facet.min, facet.max);
  const commit = (pair = latest.current) => {
    clearTimeout(timer.current);
    onPrice(pair[0] <= facet.min ? 0 : pair[0], pair[1] >= facet.max ? 0 : pair[1]);
  };
  // Keys can be pressed many times in a row: the list is filtered once, a moment after the last press.
  const commitSoon = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => commit(), 400);
  };
  const move = (which, value) =>
    setRange((old) =>
      which === 0 ? [Math.min(value, old[1]), old[1]] : [old[0], Math.max(value, old[0])],
    );
  const fromPointer = (event) => {
    const box = track.current.getBoundingClientRect();
    return round(scale.toValue((event.clientX - box.left) / box.width));
  };
  // Pressing on the bar (or a handle) moves the nearer handle there and carries on while the pointer is held.
  const press = (event) => {
    const value = fromPointer(event);
    const which = Math.abs(value - lo) < Math.abs(value - hi) || (value < hi && lo === hi) ? 0 : 1;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.drag = which;
    move(which, value);
  };
  const drag = (event) => {
    const which = event.currentTarget.dataset.drag;
    if (which !== undefined && which !== '') move(Number(which), fromPointer(event));
  };
  const release = (event) => {
    if (!event.currentTarget.dataset.drag) return;
    event.currentTarget.dataset.drag = '';
    commit();
  };
  const finishTyping = (which) => {
    if (!typed || typed[0] !== which) return;
    const value = Number(typed[1]);
    setTyped(null);
    if (!typed[1] || Number.isNaN(value)) return;
    const next =
      which === 0 ? [clamp(value, facet.min, hi), hi] : [lo, clamp(value, lo, facet.max)];
    setRange(next);
    commit(next);
  };
  const box = (which, label) => (
    <input
      inputMode="numeric"
      maxLength={8}
      aria-label={label}
      value={typed?.[0] === which ? typed[1] : formatNumber(range[which])}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setTyped([which, event.target.value.replace(/\D/g, '')])}
      onBlur={() => finishTyping(which)}
      onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
    />
  );

  return (
    <div className="range" data-testid="price-range">
      <div className="range-values">
        {box(0, 'Lowest price')}
        <span className="muted">to</span>
        {box(1, 'Highest price')}
      </div>
      <div
        className="range-bar"
        onPointerDown={press}
        onPointerMove={drag}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div className="range-track" ref={track}>
          <div
            className="range-fill"
            style={{
              left: `${scale.toPos(lo) * 100}%`,
              right: `${(1 - scale.toPos(hi)) * 100}%`,
            }}
          />
          <Thumb
            label="Lowest price"
            value={lo}
            low={facet.min}
            high={hi}
            pos={scale.toPos(lo)}
            step={step}
            onMove={(value) => move(0, value)}
            onDone={commitSoon}
          />
          <Thumb
            label="Highest price"
            value={hi}
            low={lo}
            high={facet.max}
            pos={scale.toPos(hi)}
            step={step}
            onMove={(value) => move(1, value)}
            onDone={commitSoon}
          />
        </div>
      </div>
      <div className="range-ends muted">
        <span>{formatNumber(facet.min)}</span>
        <span>{formatNumber(facet.max)}</span>
      </div>
    </div>
  );
}
