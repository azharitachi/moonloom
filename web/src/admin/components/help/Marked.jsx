import { highlight } from '../../lib/wiki/search.js';

// text with search words wrapped in <mark>
export default function Marked({ text, words }) {
  if (!words?.length) return text;
  return highlight(text, words).map((item, index) =>
    item.hit ? <mark key={index}>{item.text}</mark> : item.text,
  );
}
