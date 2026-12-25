import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { resolvedMode, setModePreference } from '../../lib/mode.js';

// One button that switches between the light and the dark look (the choice is remembered in this browser).
export default function ModeToggle({ className = '', label = false }) {
  const [mode, setMode] = useState(resolvedMode());
  useEffect(() => {
    const on = (event) => setMode(event.detail);
    window.addEventListener('moonloom:mode', on);
    return () => window.removeEventListener('moonloom:mode', on);
  }, []);
  const next = mode === 'dark' ? 'light' : 'dark';
  const text = `Switch to ${next} mode`;
  return (
    <button
      type="button"
      className={className}
      onClick={() => setModePreference(next)}
      aria-label={text}
      title={text}
      data-testid="mode-toggle"
    >
      <Icon name={mode === 'dark' ? 'sun' : 'moon'} />
      {label && (mode === 'dark' ? 'Light mode' : 'Dark mode')}
    </button>
  );
}
