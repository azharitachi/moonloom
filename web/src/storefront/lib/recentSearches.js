const KEY = 'ml_recent_searches';
export function getRecent() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}
export function addRecent(term) {
  const text = (term || '').trim();
  if (text.length < 2) return;
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify(
        [text, ...getRecent().filter((item) => item.toLowerCase() !== text.toLowerCase())].slice(
          0,
          6,
        ),
      ),
    );
  } catch {
    /* private mode */
  }
}
export function clearRecent() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
