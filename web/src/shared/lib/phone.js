// Pakistani phone numbers, written the way people read them (copy of scripts/lib/phone.mjs; tests/unit/phone.test.mjs keeps them equal).
//   mobile   0300 1234567        landline   042 35123456        with the country code   +92 300 1234567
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
