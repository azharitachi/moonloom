import React from 'react';
import Icon from './Icon.jsx';

// a field with a small icon on its left, like the main app's forms
export function IconWrap({ name, children }) {
  return (
    <span className="iw">
      <Icon name={name} />
      {children}
    </span>
  );
}
const ICON_RULES = [
  [/neon project/, 'db'],
  [/api key/, 'lock'],
  [/domain/, 'globe'],
  [/token|secret/, 'lock'],
  [/subdomain|address name/, 'link'],
  [/e-?mail/, 'mail'],
  [/phone|whatsapp/, 'phone'],
  [/zone/, 'globe'],
  [/postgres|database/, 'db'],
  [/hours|time/, 'clock'],
  [/store name/, 'store'],
  [/name/, 'user'],
  [/plan|label/, 'tag'],
  [/address|web/, 'link'],
  [/password/, 'lock'],
];
export const iconFor = (text) =>
  (ICON_RULES.find(([re]) => re.test(String(text).toLowerCase())) || [0, 'text'])[1];

// A label whose text inputs get an icon picked from the label's words. Other children (checkboxes, selects, text) stay as they are.
export default function Field({ label, icon, children, className }) {
  const name = icon || (typeof label === 'string' ? iconFor(label) : 'text');
  const wrapped = React.Children.map(children, (kid) =>
    React.isValidElement(kid) &&
    kid.type === 'input' &&
    !['checkbox', 'radio'].includes(kid.props.type) ? (
      <IconWrap name={name}>{kid}</IconWrap>
    ) : (
      kid
    ),
  );
  return (
    <label className={className}>
      {label}
      {wrapped}
    </label>
  );
}

// one choice of a group: a radio with a title and a line of explanation
export function Radio({ name, value, title, desc, checked, onChange }) {
  return (
    <label className="opt">
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} />
      <span>
        <b>{title}</b>
        {desc ? <span className="muted">{desc}</span> : null}
      </span>
    </label>
  );
}
