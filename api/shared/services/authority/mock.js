// A practice authority: answers in each real authority's shapes and checks what a real one checks (credentials, required fields,
// the sums, a repeated invoice number, a credit note for an unknown invoice). It is NOT any authority: it only knows our requests.
// Each authority's own checks live in its file (authorities/<name>.js, `mock`). Used in "practice" mode, and by
// scripts/lib/fake-authorities.mjs to stand in for the real servers in tests.
//   expect: { pos, secret, username }.   seen(usin) -> whether an invoice with that number was already accepted
import { forCode } from './registry.js';

export async function handle(code, kind, { headers = {}, body = {} }, seen, expect = {}) {
  const currentForCode = forCode(code);
  if (!currentForCode) throw new Error(`No authority called ${code}`);
  return currentForCode.mock(kind, headers, body || {}, seen, expect);
}
