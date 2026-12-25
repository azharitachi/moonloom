import { useState } from 'react';
import Inline from '../Inline.jsx';

export default function Glossary({ terms }) {
  const [query, setQuery] = useState('');
  const list = [...terms]
    .sort((left, right) => left[0].localeCompare(right[0]))
    .filter(([text, data]) => `${text} ${data}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="wk-widget">
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Filter the terms…"
        aria-label="Filter the glossary"
        maxLength={60}
      />
      <dl className="wk-terms">
        {list.map(([text, data]) => (
          <div key={text}>
            <dt>{text}</dt>
            <dd>
              <Inline text={data} />
            </dd>
          </div>
        ))}
        {!list.length && <p className="muted">No term matches.</p>}
      </dl>
    </div>
  );
}
