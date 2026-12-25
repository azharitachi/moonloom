// A random id this browser makes up once, so the shop can tell which products were looked at together.
// It is not tied to a name, an email or an account.
const KEY = 'ml_visitor';
export function visitorId() {
  try {
    let item = localStorage.getItem(KEY);
    if (!item) {
      item = (crypto.randomUUID?.() || `${Date.now()}${Math.random()}`).replace(/[^\w-]/g, '');
      item = item.padEnd(16, '0');
      localStorage.setItem(KEY, item);
    }
    return item;
  } catch {
    return '';
  }
}
