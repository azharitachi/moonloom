import React, { useId } from 'react';
import { plural } from '../lib/format.js';

// A moon that wanes as the subscription runs out: full = a fresh period, thin crescent = nearly over, dark = ended.
export default function Moon({ status, size = 24 }) {
  const id = `mn${useId().replace(/\W/g, '')}`;
  const base = '#2B3060';
  const lit = '#F4D58D';
  let body;
  if (!status || !status.ok)
    body = `<circle cx="12" cy="12" r="10.5" fill="none" stroke="#B9BCD3" stroke-width="1.5" stroke-dasharray="2.5 3"/>`;
  else if (!status.managed)
    body = `<circle cx="12" cy="12" r="11" fill="${base}"/><circle cx="12" cy="12" r="11" fill="${lit}" opacity=".55"/><path d="M7.5 12c1.6-3 3.2-3 4.5 0s2.9 3 4.5 0" fill="none" stroke="${base}" stroke-width="1.5" stroke-linecap="round"/>`;
  else if (!status.active)
    body = `<circle cx="12" cy="12" r="10.6" fill="#3A3F6E" stroke="#B8304A" stroke-width="1.2" opacity=".9"/>`;
  else {
    const rem = Date.parse(status.expiresAt) - Date.now();
    const min = Math.min(1, Math.max(0.07, rem / (90 * 86400000))); // full with 90+ days left, thinner as the end nears
    body = `<defs><mask id="${id}"><rect width="24" height="24" fill="#fff"/><circle cx="${(12 + min * 24).toFixed(2)}" cy="12" r="11.4" fill="#000"/></mask></defs><circle cx="12" cy="12" r="11" fill="${base}"/><g mask="url(#${id})"><circle cx="12" cy="12" r="11" fill="${lit}"/><circle cx="8" cy="9" r="2.3" fill="#E3BE6A" opacity=".75"/><circle cx="15" cy="14.5" r="3" fill="#E3BE6A" opacity=".6"/><circle cx="10.5" cy="16.5" r="1.4" fill="#E3BE6A" opacity=".7"/><circle cx="16" cy="7.5" r="1.2" fill="#E3BE6A" opacity=".7"/></g>`;
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={{ flex: 'none' }}
      aria-hidden="true"
      // built above from fixed shapes and numbers, never user input
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: body }}
    />
  );
}

export const tone = (status) => {
  if (!status || !status.ok || !status.managed) return 'gray';
  if (!status.active) return 'bad';
  if (status.daysLeft <= 3) return 'bad';
  return status.daysLeft <= 14 ? 'soon' : 'ok';
};
export const stateText = (status) => {
  if (!status) return 'Checking…';
  if (!status.ok) return 'Cannot read';
  if (!status.managed) return 'No time limit';
  return status.active ? `${plural(status.daysLeft, 'day')} left` : 'Ended';
};
export function StatePill({ status }) {
  return (
    <span className={`pill ${tone(status)}`} title={status?.error || ''}>
      {stateText(status)}
    </span>
  );
}
export function ThreadBar({ status, className = '' }) {
  if (!status || !status.ok || !status.managed) return <div className={`thread ${className}`} />;
  const total = Date.parse(status.expiresAt) - Date.parse(status.startedAt);
  const rem = Math.max(0, Date.parse(status.expiresAt) - Date.now());
  const kind = tone(status) === 'ok' ? '' : tone(status);
  return (
    <div className={`thread ${kind} ${className}`}>
      <i style={{ width: `${Math.round(Math.min(1, rem / Math.max(total, rem, 1)) * 100)}%` }} />
    </div>
  );
}
