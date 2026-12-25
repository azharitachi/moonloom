import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ARTICLES,
  articlesFor,
  bySlug,
  CATEGORIES,
  INDEX,
  remember,
} from '../../lib/wiki/index.js';
import { search } from '../../lib/wiki/search.js';
import Icon from '../../../shared/components/ui/Icon.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { titleOf } from '../adminLinks.js';
import ArticleBody from './ArticleBody.jsx';
import Marked from './Marked.jsx';

// Help for the page you are on, in a side panel: read an article, search, and keep your place in the form behind it.
export default function HelpDrawer({ open, onClose, path }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [slug, setSlug] = useState(null);
  const page = titleOf(path);
  const suggested = useMemo(() => articlesFor(path).slice(0, 5), [path]);
  const found = useMemo(() => (query.trim().length > 1 ? search(INDEX, query) : null), [query]);
  useEffect(() => {
    if (open) {
      setQuery('');
      setSlug(null);
    }
  }, [open, path]);
  useEffect(() => {
    if (slug) remember(slug);
  }, [slug]);
  const article = slug && bySlug[slug];
  const go = (to) => {
    onClose();
    navigate(to);
  };
  const stop = (fn) => (event) => {
    event.preventDefault();
    fn();
  };
  const hereLabel = path === '/admin' ? 'Dashboard' : page.label;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="drawer"
      title={article ? article.title : `Help: ${hereLabel}`}
    >
      <div className="wk-drawer">
        {article ? (
          <>
            <div className="row between">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSlug(null)}>
                <Icon name="left" /> Back
              </button>
              <Link
                to={`/admin/help/${article.slug}`}
                className="btn btn-soft btn-sm"
                onClick={onClose}
              >
                Open full page
              </Link>
            </div>
            <p className="muted">{article.summary}</p>
            <ArticleBody blocks={article.body} compact onNavigate={onClose} />
          </>
        ) : (
          <>
            <div className="wk-search">
              <Icon name="search" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search the help…"
                aria-label="Search the help"
                maxLength={100}
              />
            </div>
            {found ? (
              <ul className="wk-results compact">
                {found.hits.slice(0, 8).map(({ article: value, sections }) => (
                  <li key={value.slug}>
                    <a href={`/admin/help/${value.slug}`} onClick={stop(() => setSlug(value.slug))}>
                      <b>
                        <Marked text={value.title} words={found.words} />
                      </b>
                      <small>
                        {CATEGORIES.find((category) => category.id === value.category)?.title} ·{' '}
                        {value.minutes} min
                      </small>
                      <span>
                        <Marked text={value.summary} words={found.words} />
                      </span>
                    </a>
                  </li>
                ))}
                {!found.hits.length && (
                  <li className="muted">
                    Nothing found
                    {found.suggestion ? (
                      <>
                        {' '}
                        for that. Did you mean{' '}
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => setQuery(found.suggestion)}
                        >
                          {found.suggestion}
                        </button>
                        ?
                      </>
                    ) : (
                      '.'
                    )}
                  </li>
                )}
              </ul>
            ) : (
              <>
                <p className="wk-lead">Suggested for this page</p>
                <ul className="wk-results compact">
                  {suggested.map((item) => (
                    <li key={item.slug}>
                      <a href={`/admin/help/${item.slug}`} onClick={stop(() => setSlug(item.slug))}>
                        <b>{item.title}</b>
                        <small>{item.minutes} min read</small>
                        <span>{item.summary}</span>
                      </a>
                    </li>
                  ))}
                </ul>
                <div className="wk-drawer-foot">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => go('/admin/help')}
                  >
                    <Icon name="book" /> Browse all {ARTICLES.length} articles
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => go('/admin/help/keyboard-basics')}
                  >
                    <Icon name="command" /> Keyboard shortcuts
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
