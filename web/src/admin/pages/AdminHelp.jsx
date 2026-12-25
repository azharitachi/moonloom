import { useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Chip from '../../shared/components/ui/Chip.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import { Keys } from '../components/keys/ShortcutGuide.jsx';
import Marked from '../components/help/Marked.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import { ARTICLES, bySlug, CATEGORIES, inCategory, INDEX, recent } from '../lib/wiki/index.js';
import { search, snippet } from '../lib/wiki/search.js';
import { MOD } from '../lib/shortcuts.js';

const TASKS = [
  ['Add a product', 'add-product', 'tag'],
  ['Enter many products fast', 'fast-data-entry', 'command'],
  ['Run a sale or a bundle', 'promotions', 'percent'],
  ['Create a coupon code', 'coupon-codes', 'hash'],
  ['Move an order along', 'orders', 'box'],
  ['See my profit', 'purchase-price-profit', 'chart'],
  ['Import from Excel', 'import-excel', 'upload'],
  ['Change delivery fees', 'delivery-fees', 'truck'],
];

export default function AdminHelp() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') || '';
  const cat = params.get('cat') || '';
  const box = useRef(null);
  const setQ = (value) =>
    setParams(
      (previousParams) => {
        const currentParams = new URLSearchParams(previousParams);
        if (value) currentParams.set('q', value);
        else currentParams.delete('q');
        return currentParams;
      },
      { replace: true },
    );
  const setCat = (value) =>
    setParams(
      (previousParams) => {
        const currentParams = new URLSearchParams(previousParams);
        if (value) currentParams.set('cat', value);
        else currentParams.delete('cat');
        return currentParams;
      },
      { replace: true },
    );
  const res = useMemo(
    () => (query.trim() ? search(INDEX, query, { category: cat || undefined }) : null),
    [query, cat],
  );
  const seen = useMemo(
    () =>
      recent()
        .map((item) => bySlug[item])
        .filter(Boolean),
    [],
  );
  useEffect(() => {
    box.current?.focus();
  }, []);

  // arrow keys walk from the box down through the results and back
  const onKeys = (event) => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    const items = [box.current, ...document.querySelectorAll('[data-result]')];
    const index = items.indexOf(document.activeElement);
    if (index < 0) return;
    const next = items[index + (event.key === 'ArrowDown' ? 1 : -1)];
    if (next) {
      event.preventDefault();
      next.focus();
    }
  };

  return (
    <>
      <PageHeader
        title="Help & wiki"
        subtitle={`${ARTICLES.length} guides written for this store, with calculators, checklists and a keyboard trainer.`}
      />
      <div className="wk-home" onKeyDown={onKeys}>
        <div className="wk-hero">
          <div className="wk-search big">
            <Icon name="search" />
            <input
              ref={box}
              type="search"
              value={query}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Ask anything: “coupon code”, “cost price”, “export”…"
              aria-label="Search the help"
              maxLength={100}
            />
          </div>
          <div className="chip-scroll" style={{ margin: 0, padding: 0 }}>
            <Chip active={!cat} onClick={() => setCat('')}>
              Everything
            </Chip>
            {CATEGORIES.map((category) => (
              <Chip
                key={category.id}
                active={cat === category.id}
                onClick={() => setCat(cat === category.id ? '' : category.id)}
              >
                {category.title}
              </Chip>
            ))}
          </div>
        </div>

        {res ? (
          <section aria-live="polite">
            <p className="muted">
              {res.hits.length
                ? res.corrected
                  ? `${res.hits.length} result${res.hits.length === 1 ? '' : 's'} for “${res.corrected}” (showing that instead of “${query.trim()}”)`
                  : `${res.hits.length} result${res.hits.length === 1 ? '' : 's'} for “${query.trim()}”`
                : ''}
            </p>
            <ul className="wk-results">
              {res.hits.map(({ article: value, sections }) => (
                <li key={value.slug}>
                  <Link
                    data-result
                    to={`/admin/help/${value.slug}${sections[0]?.id ? `#${sections[0].id}` : ''}`}
                  >
                    <b>
                      <Marked text={value.title} words={res.words} />
                    </b>
                    <small>
                      {CATEGORIES.find((category) => category.id === value.category)?.title} ·{' '}
                      {value.minutes} min · {value.level}
                    </small>
                    <span>
                      <Marked text={value.summary} words={res.words} />
                    </span>
                    {sections[0]?.heading && (
                      <em>
                        In “{sections[0].heading}”:{' '}
                        {snippet(sections[0].text, res.words).map((item, index) =>
                          item.hit ? <mark key={index}>{item.text}</mark> : item.text,
                        )}
                      </em>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
            {!res.hits.length && (
              <div className="wk-empty">
                <h2>No guide matches “{query.trim()}”</h2>
                {res.suggestion && (
                  <p>
                    Did you mean{' '}
                    <button type="button" className="link-btn" onClick={() => setQ(res.suggestion)}>
                      {res.suggestion}
                    </button>
                    ?
                  </p>
                )}
                <p>
                  Try fewer or simpler words (“discount” instead of “how do I give customers money
                  off”), or remove the category filter. You can also browse by topic below.
                </p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setQ('');
                    setCat('');
                  }}
                >
                  Clear search
                </button>
              </div>
            )}
          </section>
        ) : (
          <>
            <section>
              <h2 className="wk-lead">I want to…</h2>
              <ul className="wk-tasks">
                {TASKS.map(([label, slug, icon]) => (
                  <li key={slug}>
                    <Link data-result to={`/admin/help/${slug}`}>
                      <Icon name={icon} />
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <div className="wk-feature">
              <Link data-result to="/admin/help/welcome" className="wk-card hot">
                <b>New here? Start with your first hour</b>
                <span>
                  A checklist from empty store to first order, with a shortcut to every step.
                </span>
              </Link>
              <Link data-result to="/admin/help/keyboard-basics" className="wk-card">
                <b>Work without the mouse</b>
                <span>
                  Press <Keys keys={[MOD, 'K']} /> anywhere to jump to any page, product or
                  customer.
                </span>
              </Link>
            </div>
            {seen.length > 0 && (
              <section>
                <h2 className="wk-lead">Recently read</h2>
                <ul className="wk-pills">
                  {seen.map((item) => (
                    <li key={item.slug}>
                      <Link data-result to={`/admin/help/${item.slug}`}>
                        {item.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {CATEGORIES.filter((category) => !cat || category.id === cat).map((category) => (
              <section key={category.id} className="wk-cat">
                <h2 className="wk-lead">
                  <Icon name={category.icon} /> {category.title}
                </h2>
                <p className="muted">{category.text}</p>
                <ul className="wk-articles">
                  {inCategory(category.id).map((item) => (
                    <li key={item.slug}>
                      <Link data-result to={`/admin/help/${item.slug}`}>
                        <b>{item.title}</b>
                        <span>{item.summary}</span>
                        <small>
                          {item.minutes} min · {item.level}
                        </small>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>
    </>
  );
}
