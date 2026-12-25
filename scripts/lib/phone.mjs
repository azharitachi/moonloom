// Pakistani phone numbers, written the way people read them. The same rules are copied in web/src/shared/lib/phone.js (the shop)
// and web/src/console/lib/format.js (the Console screens); tests/unit/phone.test.mjs checks that all three give the same answers.
//   mobile   0300 1234567        landline   042 35123456        with the country code   +92 300 1234567
// Typing "03001234567", "+923001234567" or "0092 300 1234567" all come out right. Only digits and a leading + are kept.
export function formatPhone(raw, { international = false } = {}) {
  const text = String(raw ?? '').trim();
  let digits = text.replace(/\D/g, '');
  if (digits.startsWith('0092')) digits = digits.slice(2);
  const abroad = international || text.startsWith('+') || digits.startsWith('92');
  if (!digits) return abroad && text.startsWith('+') ? '+' : '';
  let national = digits.startsWith('92') ? digits.slice(2) : digits.replace(/^0/, '');
  national = national.slice(0, 10);
  const split = (value) => {
    const head = value.startsWith('3') ? 3 : 2; // mobile 3xx, landline: 2 digit area code
    return [value.slice(0, head), value.slice(head)].filter(Boolean).join(' ');
  };
  if (abroad) return national ? `+92 ${split(national)}` : '+92';
  return national ? `0${split(national)}` : '0';
}
// A complete number: a mobile of 10 digits after the 0, or a landline of 9 to 10. Throws a plain message otherwise.
export function checkPhone(raw, label = 'The phone number') {
  const shown = formatPhone(raw);
  const national = shown.replace(/\D/g, '').slice(shown.startsWith('+') ? 2 : 1);
  const mobile = national.startsWith('3') && national.length === 10;
  const landline = !national.startsWith('3') && national.length >= 9 && national.length <= 10;
  if (!mobile && !landline)
    throw new Error(`${label} must be a Pakistani number like 0300 1234567 or 042 35123456.`);
  return shown;
}
