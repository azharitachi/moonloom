import { useState } from 'react';
import { formatNumber, formatPrice } from '../../../shared/lib/format.js';

// Bars per day / week / month, drawn in SVG so it prints and scales to any screen.
// Hover or focus a bar (or use the arrow keys) and the readout above the chart names the period and its numbers.
export const labelFor = (key, group, long = false) => {
  if (group === 'month')
    return new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-GB', {
      month: long ? 'long' : 'short',
      year: long ? 'numeric' : '2-digit',
      timeZone: 'UTC',
    });
  return new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', {
    ...(long ? { weekday: 'short', year: 'numeric' } : {}),
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
};
const nice = (max) => {
  if (max <= 0) return 1;
  const item = 10 ** Math.floor(Math.log10(max));
  const number = max / item;
  return (number <= 1 ? 1 : number <= 2 ? 2 : number <= 5 ? 5 : 10) * item;
};
const short = (text) =>
  text >= 1e6
    ? `${+(text / 1e6).toFixed(1)}m`
    : text >= 1000
      ? `${Math.round(text / 1000)}k`
      : Math.round(text);

export const METRICS = [
  ['sales', 'Sales', formatPrice],
  ['net', 'Net', formatPrice],
  ['orders', 'Orders', formatNumber],
];

export default function ReportChart({ data, group, field = 'sales', title }) {
  const [hot, setHot] = useState(null);
  const fmt = (METRICS.find((metric) => metric[0] === field) || METRICS[0])[2];
  const WIDTH = 720;
  const HEIGHT = 240;
  const PAD_LEFT = 54;
  const PAD_RIGHT = 8;
  const PAD_TOP = 10;
  const PAD_BOTTOM = 28;
  const max = nice(Math.max(0, ...data.map((item) => item[field])));
  const bw = (WIDTH - PAD_LEFT - PAD_RIGHT) / Math.max(1, data.length);
  const every = Math.max(1, Math.ceil(data.length / 10));
  const callback = (value) => PAD_TOP + (HEIGHT - PAD_TOP - PAD_BOTTOM) * (1 - value / max);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((item) => max * item);
  const empty = data.every((item) => item[field] === 0);
  const best = data.reduce(
    (currentTotal, item, index) =>
      item[field] > (data[currentTotal]?.[field] ?? -1) ? index : currentTotal,
    0,
  );
  const total = data.reduce((currentTotal, item) => currentTotal + item[field], 0);
  const avg = data.length ? total / data.length : 0;
  const shown = hot ?? (empty ? null : best);
  const row = shown === null ? null : data[shown];
  const move = (event, index) => {
    const to = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: data.length - 1 }[
      event.key
    ];
    if (to === undefined || !data[to]) return;
    event.preventDefault();
    setHot(to);
    event.currentTarget.parentElement.querySelectorAll('[data-bar]')[to]?.focus();
  };
  return (
    <figure className="rp-chart" aria-label={title}>
      <div className="rp-readout" aria-live="polite">
        {row ? (
          <>
            <b>{labelFor(row.key, group, true)}</b>
            <span>
              {fmt(row[field])}
              {field !== 'orders' &&
                ` · ${formatNumber(row.orders)} order${row.orders === 1 ? '' : 's'}`}
            </span>
            {hot === null && (
              <em>best {group === 'month' ? 'month' : group === 'week' ? 'week' : 'day'}</em>
            )}
          </>
        ) : (
          <span className="muted">Nothing in this period</span>
        )}
      </div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={title}
        onMouseLeave={() => setHot(null)}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={PAD_LEFT}
              x2={WIDTH - PAD_RIGHT}
              y1={callback(tick)}
              y2={callback(tick)}
              className="rp-grid"
            />
            <text x={PAD_LEFT - 6} y={callback(tick) + 4} textAnchor="end" className="rp-axis">
              {short(tick)}
            </text>
          </g>
        ))}
        {!empty && data.length > 2 && (
          <g>
            <line
              x1={PAD_LEFT}
              x2={WIDTH - PAD_RIGHT}
              y1={callback(avg)}
              y2={callback(avg)}
              className="rp-avg"
            />
            <text x={PAD_LEFT + 4} y={callback(avg) - 4} textAnchor="start" className="rp-axis">
              average {short(avg)}
            </text>
          </g>
        )}
        {data.map((item, index) => {
          const currentMax = Math.max(
            item[field] > 0 ? 2 : 0,
            (HEIGHT - PAD_TOP - PAD_BOTTOM) * (item[field] / max),
          );
          const on = shown === index;
          return (
            <g key={item.key}>
              <rect
                x={PAD_LEFT + index * bw}
                y={PAD_TOP}
                width={bw}
                height={HEIGHT - PAD_TOP - PAD_BOTTOM}
                fill="transparent"
                onMouseEnter={() => setHot(index)}
              />
              <rect
                data-bar
                tabIndex={0}
                role="img"
                aria-label={`${labelFor(item.key, group, true)}: ${fmt(item[field])}`}
                x={PAD_LEFT + index * bw + bw * 0.14}
                y={HEIGHT - PAD_BOTTOM - currentMax}
                width={Math.max(1, bw * 0.72)}
                height={currentMax}
                rx={Math.min(4, bw * 0.2)}
                className={`rp-bar${on ? ' on' : ''}`}
                onFocus={() => setHot(index)}
                onBlur={() => setHot(null)}
                onKeyDown={(event) => move(event, index)}
              />
              {index % every === 0 && (
                <text
                  x={PAD_LEFT + index * bw + bw / 2}
                  y={HEIGHT - 8}
                  textAnchor="middle"
                  className="rp-axis"
                >
                  {labelFor(item.key, group)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {empty && <figcaption className="muted">No sales in this period.</figcaption>}
    </figure>
  );
}
