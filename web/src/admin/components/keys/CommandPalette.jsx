import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { adminApi } from '../../api/adminApi.js';
import { useDebounce } from '../../../shared/hooks/useDebounce.js';
import { ALT, MOD, NAV } from '../../lib/shortcuts.js';
import { mayOpen } from '../adminLinks.js';
import { useAccess } from '../../hooks/useAccess.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import { Keys } from './ShortcutGuide.jsx';

const ICON = {
  '/admin': 'chart',
  '/admin/orders': 'box',
  '/admin/products': 'tag',
  '/admin/promotions': 'tag',
  '/admin/categories': 'grid',
  '/admin/customers': 'users',
  '/admin/filters': 'filter',
  '/admin/appearance': 'palette',
  '/admin/email': 'mail',
  '/admin/import': 'upload',
  '/admin/settings': 'sliders',
  '/admin/help': 'book',
};
const norm = (text) => String(text || '').toLowerCase();
const matches = (text, query) =>
  query
    .split(/\s+/)
    .filter(Boolean)
    .every((part) => norm(text).includes(part));

// Ctrl/Cmd + K: one box to reach any page, create something, or find a product, customer or order.
export default function CommandPalette({ open, onClose, navigate, onGuide, onLogout }) {
  const access = useAccess();
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(0);
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState(null);
  const [orders, setOrders] = useState(null);
  const [wiki, setWiki] = useState(null); // help articles are loaded the first time the palette opens
  const input = useRef(null);
  const back = useRef(null);
  const dq = useDebounce(search.trim(), 200);

  useEffect(() => {
    if (!open) return undefined;
    back.current = document.activeElement;
    setSearch('');
    setActive(0);
    setProducts([]);
    setTimeout(() => input.current?.focus(), 0);
    if (!wiki)
      Promise.all([import('../../lib/wiki/index.js'), import('../../lib/wiki/search.js')])
        .then(([item, text]) => setWiki({ index: item.INDEX, search: text.search }))
        .catch(() => {});
    if (!customers)
      adminApi
        .customers()
        .then((result) => setCustomers(result.customers || result.items || result || []))
        .catch(() => setCustomers([]));
    if (!orders)
      adminApi.orders
        .list({ limit: 50 })
        .then((cat) => setOrders(cat.orders || cat.items || []))
        .catch(() => setOrders([]));
    const esc = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('keydown', esc);
      back.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || dq.length < 2) {
      setProducts([]);
      return undefined;
    }
    let live = true;
    adminApi.products
      .list({ q: dq, limit: 6 })
      .then((cat) => live && setProducts(cat.items || cat.products || []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [dq, open]);

  const groups = useMemo(() => {
    const go = (path) => () => navigate(path);
    const pages = NAV.filter(([, path]) => mayOpen(path, access)).map(([key, path, label]) => ({
      id: path,
      label,
      icon: ICON[path],
      hint: [ALT, key.toUpperCase()],
      run: go(path),
    }));
    const actions = [
      { id: 'new-product', label: 'New product', icon: 'plus', run: go('/admin/products/new') },
      { id: 'new-promo', label: 'New promotion', icon: 'plus', run: go('/admin/promotions/new') },
      {
        id: 'import',
        label: 'Import products from Excel',
        icon: 'upload',
        run: go('/admin/import'),
      },
      { id: 'store', label: 'View store', icon: 'store', run: () => window.open('/', '_blank') },
      { id: 'help', label: 'Help & wiki', icon: 'book', run: go('/admin/help') },
      { id: 'guide', label: 'Keyboard shortcuts', icon: 'hash', hint: [MOD, '/'], run: onGuide },
      { id: 'logout', label: 'Log out', icon: 'logout', run: onLogout },
    ];
    const query = norm(search).trim();
    const out = [];
    const pick = (title, list) => list.length && out.push({ title, items: list });
    pick(
      'Go to',
      pages.filter((page) => matches(page.label, query)),
    );
    pick(
      'Do',
      actions.filter((action) => matches(action.label, query)),
    );
    if (query.length >= 2) {
      pick(
        'Products',
        products.map((product) => ({
          id: `p-${product.id}`,
          label: product.name,
          sub: product.category_name || product.category,
          icon: 'tag',
          run: go(`/admin/products/${product.id}`),
        })),
      );
      pick(
        'Customers',
        (customers || [])
          .filter((customer) =>
            matches(`${customer.name} ${customer.email} ${customer.phone}`, query),
          )
          .slice(0, 5)
          .map((customer) => ({
            id: `c-${customer.id}`,
            label: customer.name || customer.email,
            sub: customer.email,
            icon: 'user',
            run: go(`/admin/customers/${customer.id}`),
          })),
      );
      pick(
        'Recent orders',
        (orders || [])
          .filter((order) =>
            matches(
              `${order.order_number} ${order.customer_name} ${order.email} ${order.phone}`,
              query,
            ),
          )
          .slice(0, 5)
          .map((order) => ({
            id: `o-${order.id}`,
            label: order.order_number,
            sub: `${order.customer_name} · ${order.status}`,
            icon: 'box',
            run: go('/admin/orders'),
          })),
      );
    }
    if (query.length >= 2 && wiki) {
      const hits = wiki.search(wiki.index, query).hits.slice(0, 4);
      pick(
        'Help',
        hits.map(({ article: value }) => ({
          id: `h-${value.slug}`,
          label: value.title,
          sub: value.summary.slice(0, 70),
          icon: 'book',
          run: go(`/admin/help/${value.slug}`),
        })),
      );
    }
    return out;
  }, [search, products, customers, orders, wiki, navigate, onGuide, onLogout, access]);

  const flat = groups.flatMap((group) => group.items);
  useEffect(() => setActive(0), [search]);
  useEffect(() => {
    document.getElementById(`cp-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;
  const choose = (item) => {
    onClose();
    setTimeout(item.run, 0);
  };
  const onKey = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((previousActive) => Math.min(flat.length - 1, previousActive + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((previousActive) => Math.max(0, previousActive - 1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActive(flat.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (flat[active]) choose(flat[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'Tab') event.preventDefault();
  };

  let number = -1;
  return createPortal(
    <div className="cp-root" onKeyDown={onKey}>
      <div className="cp-backdrop" onClick={onClose} />
      <div className="cp" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="cp-input">
          <Icon name="search" />
          <input
            ref={input}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Go to a page, or search products, customers, orders…"
            maxLength={100}
            role="combobox"
            aria-expanded="true"
            aria-controls="cp-list"
            aria-activedescendant={flat.length ? `cp-${active}` : undefined}
            aria-label="Search commands"
            autoComplete="off"
            spellCheck="false"
          />
          <kbd>Esc</kbd>
        </div>
        <div id="cp-list" role="listbox" className="cp-list">
          {!flat.length && (
            <p className="cp-empty">
              {search.trim().length < 2
                ? 'Nothing matches.'
                : 'No page, product, customer or order matches.'}
            </p>
          )}
          {groups.map((group) => (
            <div key={group.title} role="group" aria-label={group.title}>
              <p className="cp-title">{group.title}</p>
              {group.items.map((it) => {
                number += 1;
                const index = number;
                return (
                  <div
                    key={it.id}
                    id={`cp-${index}`}
                    role="option"
                    aria-selected={index === active}
                    className={`cp-item${index === active ? ' on' : ''}`}
                    onMouseMove={() => setActive(index)}
                    onClick={() => choose(it)}
                  >
                    <Icon name={it.icon || 'right'} />
                    <span className="cp-label">
                      {it.label}
                      {it.sub && <small>{it.sub}</small>}
                    </span>
                    {it.hint && <Keys keys={it.hint} />}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="cp-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> choose
          </span>
          <span>
            <kbd>Enter</kbd> open
          </span>
          <span>
            <kbd>Esc</kbd> close
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
