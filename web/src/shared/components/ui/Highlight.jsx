// Wraps the words of `q` found in `text` with <mark>. Safe: no HTML is built from user input.
export default function Highlight({ text, q: query }) {
  const words = (query || '')
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 1)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return text;
  const re = new RegExp(`(${words.join('|')})`, 'gi');
  return text.split(re).map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part));
}
