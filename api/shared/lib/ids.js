// Ids, timestamps and order numbers.
export const newId = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();

function newOrderNumber() {
  const date = new Date();
  const stamp = `${String(date.getFullYear()).slice(2)}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  const rand = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
  return `ML-${stamp}-${rand}`;
}

// An order number nobody has used yet. The 4-digit tail is random, so on a busy day two orders can draw the same one
// (about even odds after ~120 orders in a day) and the unique index would turn the sale into an error. Check first;
// after a few clashes widen the tail so the shop never runs out.
export async function uniqueOrderNumber(db) {
  for (let index = 0; index < 8; index += 1) {
    const number =
      index < 5
        ? newOrderNumber()
        : `${newOrderNumber()}${Math.floor(Math.random() * 100)
            .toString()
            .padStart(2, '0')}`;
    if (!(await db.first('SELECT 1 AS x FROM orders WHERE order_number = ?', [number])))
      return number;
  }
  return `${newOrderNumber()}${Date.now().toString().slice(-4)}`;
}
