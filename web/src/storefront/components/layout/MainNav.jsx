import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { useSite } from '../../../shared/hooks/useSettings.js';
import Icon from '../../../shared/components/ui/Icon.jsx';

// Desktop only (phones use the menu drawer). Shows the first `nav.max_inline` categories and
// tucks the rest into a "More" popover, so the bar never wraps or overflows however many
// categories the admin adds. Active state compares the full URL (every link is /shop?...).
export default function MainNav() {
  const { data } = useFetch(() => catalogApi.categories(), []);
  const { nav } = useSite();
  const { pathname, search } = useLocation();
  const here = pathname + search;
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => setOpen(false), [here]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (!ref.current?.contains(event.target)) setOpen(false);
    };
    const esc = (event) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const cats = data?.items || [];
  const max = nav.max_inline || 5;
  const [fit, setFit] = useState(max);
  const navRef = useRef(null);
  const meas = useRef(null);

  // Measure how many categories really fit next to the logo/search, so the bar never collides.
  useLayoutEffect(() => {
    const el = navRef.current;
    const { current } = meas;
    if (!el || !current) return undefined;
    const compute = () => {
      const { clientWidth } = el;
      if (!clientWidth) return;
      const kids = [...current.children];
      const fixedW = (cls) =>
        kids
          .filter((kid) => kid.classList.contains(cls))
          .reduce((currentTotal, kid) => currentTotal + kid.offsetWidth + 4, 0);
      const base = fixedW('m-fixed');
      const more = fixedW('m-more');
      const catsW = kids
        .filter((kid) => kid.classList.contains('m-cat'))
        .map((kid) => kid.offsetWidth + 4);
      const total = base + catsW.reduce((currentTotal, item) => currentTotal + item, 0);
      let number = catsW.length;
      if (total > clientWidth) {
        // not everything fits: reserve room for "More"
        let used = base + more;
        number = 0;
        for (const cw of catsW) {
          if (used + cw > clientWidth) break;
          used += cw;
          number += 1;
        }
      }
      setFit(number);
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [cats.length, nav.show_new, nav.show_sale, nav.new_label, nav.sale_label]);

  const count = Math.min(max, fit, cats.length);
  const inline = cats.slice(0, count);
  const rest = cats.slice(count);
  const link = (to, label, cls = '') => (
    <Link key={to} to={to} className={`${cls}${here === to ? ' active' : ''}`.trim()}>
      {label}
    </Link>
  );
  const catTo = (customer) => `/shop?category=${customer.slug}`;
  const restActive = rest.some((item) => here === catTo(item));

  return (
    <nav className="main-nav hide-mobile" aria-label="Main" ref={navRef}>
      <div className="nav-measure" ref={meas} aria-hidden="true">
        {nav.show_new && <a className="m-fixed">{nav.new_label}</a>}
        {nav.show_sale && <a className="m-fixed">{nav.sale_label}</a>}
        <a className="m-more">More ▾</a>
        {cats.map((cat) => (
          <a key={cat.id} className="m-cat">
            {cat.name}
          </a>
        ))}
      </div>
      {nav.show_new && link('/shop?sort=newest', nav.new_label)}
      {inline.map((item) => link(catTo(item), item.name))}
      {rest.length > 0 && (
        <div className="nav-more" ref={ref}>
          <button
            type="button"
            className={`nav-more-btn${restActive ? ' active' : ''}`}
            aria-expanded={open}
            onClick={() => setOpen((previousOpen) => !previousOpen)}
          >
            More <Icon name="down" width={14} height={14} />
          </button>
          {open && (
            <div className="nav-pop" role="menu">
              {rest.map((item) => (
                <Link
                  key={item.id}
                  role="menuitem"
                  to={catTo(item)}
                  className={here === catTo(item) ? 'active' : ''}
                >
                  {item.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
      {nav.show_sale && link('/shop?sale=1', nav.sale_label, 'nav-sale')}
    </nav>
  );
}
