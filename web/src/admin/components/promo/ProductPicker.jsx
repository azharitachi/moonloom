import { useEffect, useRef, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import { LIMITS as limits } from '../../../shared/lib/limits.js';
import Icon from '../../../shared/components/ui/Icon.jsx';

// Search the catalogue and pick a product. onPick(product) gets {id, name, image}.
// Same look as the app's dropdowns: search box with an icon, results in the same popover list.
export default function ProductPicker({ onPick, placeholder = 'Search products to add…' }) {
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const list = useRef(null);
  const term = query.trim();

  useEffect(() => {
    if (term.length < 2) {
      setRows([]);
      setBusy(false);
      return undefined;
    }
    let live = true;
    setBusy(true);
    const currentSetTimeout = setTimeout(
      () =>
        adminApi.products
          .list({ q: term, limit: 8 })
          .then((result) => live && setRows(result.items || []))
          .catch(() => live && setRows([]))
          .finally(() => live && setBusy(false)),
      200,
    );
    return () => {
      live = false;
      clearTimeout(currentSetTimeout);
    };
  }, [term]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => !root.current?.contains(event.target) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const pick = (product) => {
    onPick({ id: product.id, name: product.name, image: product.images?.[0] || '' });
    setQuery('');
    setRows([]);
    setOpen(false);
  };
  const opts = () => [...(list.current?.querySelectorAll('[role=option]') || [])];
  const onInputKey = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      opts()[0]?.focus();
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  };
  const onListKey = (event) => {
    const currentOpts = opts();
    const index = currentOpts.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      currentOpts[Math.min(currentOpts.length - 1, index + 1)]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (index <= 0) root.current?.querySelector('input')?.focus();
      else currentOpts[index - 1]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      root.current?.querySelector('input')?.focus();
    }
  };

  const show = open && term.length >= 2;
  return (
    <div className="select pp" ref={root}>
      <span className="input-wrap has-icon">
        <Icon name="search" className="icon field-icon" />
        <input
          type="text"
          role="combobox"
          aria-expanded={show}
          aria-controls="pp-results"
          autoComplete="off"
          maxLength={limits.search}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onInputKey}
          placeholder={placeholder}
          aria-label="Search products"
        />
      </span>
      {show && (
        <div className="select-pop pp-pop">
          {busy && !rows.length ? (
            <p className="pp-empty muted">Searching…</p>
          ) : !rows.length ? (
            <p className="pp-empty muted">No product matches “{term}”.</p>
          ) : (
            <ul
              className="select-list"
              role="listbox"
              id="pp-results"
              ref={list}
              onKeyDown={onListKey}
              aria-label="Products"
            >
              {rows.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected="false"
                    tabIndex={-1}
                    className="select-option pp-option"
                    onClick={() => pick(row)}
                  >
                    {row.images?.[0] ? (
                      <img src={row.images[0]} alt="" />
                    ) : (
                      <span className="pp-ph" />
                    )}
                    <span>{row.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
