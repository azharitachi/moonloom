import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import ArticleBody from '../components/help/ArticleBody.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { ARTICLES, bySlug, CATEGORIES, inCategory, remember } from '../lib/wiki/index.js';

export default function AdminHelpArticle() {
  const { slug } = useParams();
  const { hash } = useLocation();
  const toast = useToast();
  const value = bySlug[slug];
  const [active, setActive] = useState('');
  const toc = useMemo(
    () =>
      value
        ? value.body.filter((item) => item.h).map((item) => ({ id: item.id, text: item.h }))
        : [],
    [value],
  );
  useEffect(() => {
    if (value) remember(value.slug);
  }, [value]);

  // deep link: scroll to the section named in the address; otherwise start at the top
  useEffect(() => {
    if (!value) return;
    const id = decodeURIComponent(hash.slice(1));
    const el = id && document.getElementById(id);
    if (el) setTimeout(() => el.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
    else window.scrollTo({ top: 0 });
  }, [value, hash]);

  // highlight the section being read in the contents list
  useEffect(() => {
    if (!toc.length) return undefined;
    const obs = new IntersectionObserver(
      (entries) => {
        const seen = entries
          .filter((entry) => entry.isIntersecting)
          .sort((left, right) => left.boundingClientRect.top - right.boundingClientRect.top)[0];
        if (seen) setActive(seen.target.id);
      },
      { rootMargin: '-80px 0px -65% 0px' },
    );
    toc.forEach((item) => {
      const el = document.getElementById(item.id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, [toc]);

  if (!value) {
    return (
      <>
        <PageHeader title="Article not found" subtitle="It may have been renamed." />
        <p>
          <Link to="/admin/help" className="btn btn-soft">
            Back to Help & wiki
          </Link>
        </p>
      </>
    );
  }
  const cat = CATEGORIES.find((category) => category.id === value.category);
  const siblings = inCategory(value.category);
  const at = siblings.findIndex((sibling) => sibling.slug === value.slug);
  const prev = siblings[at - 1];
  const next = siblings[at + 1];
  const related = value.related.map((item) => bySlug[item]).filter(Boolean);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/admin/help/${value.slug}`);
      toast('Link copied');
    } catch {
      toast('Copy the address from the browser bar');
    }
  };

  return (
    <>
      <nav className="wk-crumbs" aria-label="Breadcrumb">
        <Link to="/admin/help">Help</Link>
        <Icon name="right" />
        <Link to={`/admin/help?cat=${value.category}`}>{cat?.title}</Link>
        <Icon name="right" />
        <span aria-current="page">{value.title}</span>
      </nav>
      <PageHeader title={value.title} subtitle={value.summary}>
        <Button variant="ghost" size="sm" onClick={copy}>
          <Icon name="link" /> Copy link
        </Button>
        <Button variant="ghost" size="sm" onClick={() => window.print()}>
          Print
        </Button>
      </PageHeader>
      <p className="wk-meta">
        <span>{cat?.title}</span>
        <span>{value.minutes} min read</span>
        <span>{value.level}</span>
      </p>
      <div className="wk-article">
        <article>
          <ArticleBody blocks={value.body} />
        </article>
        {toc.length > 1 && (
          <aside className="wk-toc" aria-label="On this page">
            <b>On this page</b>
            <ol>
              {toc.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className={active === item.id ? 'on' : ''}
                    aria-current={active === item.id ? 'location' : undefined}
                  >
                    {item.text}
                  </a>
                </li>
              ))}
            </ol>
          </aside>
        )}
      </div>
      {related.length > 0 && (
        <section className="wk-related">
          <h2 className="wk-lead">Related</h2>
          <ul className="wk-articles">
            {related.map((item) => (
              <li key={item.slug}>
                <Link to={`/admin/help/${item.slug}`}>
                  <b>{item.title}</b>
                  <span>{item.summary}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <nav className="wk-prevnext" aria-label="More in this topic">
        {prev ? (
          <Link to={`/admin/help/${prev.slug}`}>
            <small>Previous</small>
            {prev.title}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link to={`/admin/help/${next.slug}`} className="r">
            <small>Next</small>
            {next.title}
          </Link>
        ) : (
          <span />
        )}
      </nav>
      <p className="wk-foot muted">
        Can’t find an answer? <Link to="/admin/help">Search all {ARTICLES.length} guides</Link>.
      </p>
    </>
  );
}
