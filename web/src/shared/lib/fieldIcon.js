// Picks a small leading icon for a form field from its type and label, so forms read at a glance.
// A field can override it with icon="name" (or icon={false} for none).
const RULES = [
  [/e-?mail/, 'mail'],
  [/phone|whatsapp|mobile/, 'phone'],
  [/password/, 'lock'],
  [/address|street|city|location|town/, 'pin'],
  [/image|photo|logo|picture/, 'image'],
  [/link|url|website/, 'link'],
  [/percent|%/, 'percent'],
  [/price|fee|amount|cost|spend|delivery|minimum order|set price|free delivery/, 'cash'],
  [/categor/, 'grid'],
  [/promo|code|badge|coupon/, 'tag'],
  [/sku|stock|qty|quantity|limit|position|order of|number|digits|count/, 'hash'],
  [/start|end|date|time|schedule/, 'calendar'],
  [/full name|your name|customer|sender|first name|last name/, 'user'],
  [/note|message|description|body|text|footer|about/, 'chat'],
];
export function iconFor(label, { type, inputMode } = {}) {
  if (type === 'email') return 'mail';
  if (type === 'tel' || inputMode === 'tel') return 'phone';
  if (type === 'password') return 'lock';
  if (type === 'datetime-local' || type === 'date') return 'calendar';
  if (type === 'search') return 'search';
  const lowerCase = (typeof label === 'string' ? label : '').toLowerCase();
  for (const [re, name] of RULES) if (re.test(lowerCase)) return name;
  return type === 'number' ? 'hash' : 'text';
}
