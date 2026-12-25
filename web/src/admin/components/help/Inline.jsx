import { Link } from 'react-router-dom';
import { ALT, MOD } from '../../lib/shortcuts.js';
import { Keys } from '../keys/ShortcutGuide.jsx';

export const keyLabel = (key) => ({ Mod: MOD, Alt: ALT })[key] || key;

// **bold**, `code`, [text](/admin/path), [[Mod+K]] keyboard keys, *italic*
const RE = /(\*\*[^*]+\*\*|`[^`]+`|\[\[[^\]]+\]\]|\[[^\]]+\]\([^)]+\)|\*[^*\s][^*]*\*)/g;

export default function Inline({ text, onNavigate }) {
  if (text == null) return null;
  return String(text)
    .split(RE)
    .filter(Boolean)
    .map((part, index) => {
      if (part.startsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>;
      if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
      if (part.startsWith('[['))
        return <Keys key={index} keys={part.slice(2, -2).split('+').map(keyLabel)} />;
      if (part.startsWith('[')) {
        const [, label, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
        return /^https?:/.test(href) ? (
          <a key={index} href={href} target="_blank" rel="noreferrer">
            {label}
          </a>
        ) : (
          <Link key={index} to={href} onClick={onNavigate}>
            {label}
          </Link>
        );
      }
      if (part.startsWith('*') && part.length > 2) return <em key={index}>{part.slice(1, -1)}</em>;
      return part;
    });
}
