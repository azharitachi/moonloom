import { useEffect, useMemo, useRef, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Toolbar from '../components/ui/Toolbar.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { ErrorMessage, TableSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import Select from '../../shared/components/ui/Select.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { formatPrice } from '../../shared/lib/format.js';
import { readWorkbook } from '../lib/xlsxSheets.js';
import { downloadBlob, makeXlsx } from '../lib/xlsxWrite.js';

const FIELDS = [
  ['price', 'Price'],
  ['compare_at_price', 'Price before discount'],
  ['cost_price', 'Purchase price'],
];
const FIELD_NAME = Object.fromEntries(FIELDS);
const MAX_BYTES = 5 * 1024 * 1024;
const rk = (result) => `${result.id}|${result.variant_id || ''}`;
const show = (value) => (value === null || value === undefined ? '' : String(value));
const num = (text) => Number(String(text).replace(/[,\s]/g, ''));

// Change many prices at once: type in the list, change everything shown by a percentage or an amount, or use an Excel file.
// Every way ends in the same check ("Review") before anything is saved.
export default function AdminPrices() {
  const [rows, setRows] = useState(null);
  const [edits, setEdits] = useState({}); // { 'id|variant': { price: '2400', ... } } only what differs from the store
  const [query, setQuery] = useState('');
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [showCost, setShowCost] = useState(false);
  const [review, setReview] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [tool, setTool] = useState({ dir: 'up', amount: '', unit: 'percent', round: '1' });
  const file = useRef(null);
  const toast = useToast();

  const load = async () => {
    setError('');
    try {
      setRows((await adminApi.prices.list()).items);
    } catch (failure) {
      setError(failure.message);
    }
  };
  useEffect(() => {
    load();
  }, []);

  const value = (result, item) => edits[rk(result)]?.[item] ?? show(result[item]);
  const changedCount = Object.keys(edits).length;
  const setEdit = (result, item, other) =>
    setEdits((all) => {
      const mine = { ...all[rk(result)] };
      if (other === show(result[item])) delete mine[item];
      else mine[item] = other;
      const next = { ...all };
      if (Object.keys(mine).length) next[rk(result)] = mine;
      else delete next[rk(result)];
      return next;
    });

  const shown = useMemo(() => {
    const word = query.trim().toLowerCase();
    return (rows || []).filter(
      (row) =>
        (!word || `${row.name} ${row.variant} ${row.category}`.toLowerCase().includes(word)) &&
        (!onlyChanged || edits[rk(row)]),
    );
  }, [rows, query, onlyChanged, edits]);

  // ---- change everything shown ----
  const bulkTargets = shown.filter((item) => !item.tba && item.price !== null);
  const bulkNew = (result) => {
    const by = num(tool.amount);
    const base = result.price; // from the price in the store, so pressing Apply again does not stack
    const raw =
      tool.unit === 'percent'
        ? base * (1 + (tool.dir === 'up' ? 1 : -1) * (by / 100))
        : base + (tool.dir === 'up' ? by : -by);
    const step = Number(tool.round) || 1;
    return Math.max(1, Math.round(raw / step) * step);
  };
  const applyBulk = () => {
    if (!(num(tool.amount) > 0)) return toast('Type how much to change the prices by.');
    if (!bulkTargets.length) return toast('There are no prices shown to change.');
    setEdits((all) => {
      const next = { ...all };
      for (const bulkTarget of bulkTargets) {
        const mine = { ...next[rk(bulkTarget)] };
        const text = String(bulkNew(bulkTarget));
        if (text === show(bulkTarget.price)) delete mine.price;
        else mine.price = text;
        if (Object.keys(mine).length) next[rk(bulkTarget)] = mine;
        else delete next[rk(bulkTarget)];
      }
      return next;
    });
    setReview(null);
    toast(
      `${bulkTargets.length} price${bulkTargets.length === 1 ? '' : 's'} changed on screen. Check them, then press Review and save.`,
    );
  };

  // ---- Excel ----
  const download = () => {
    const sheet = [
      [
        'Product',
        'Variant',
        'Category',
        'Price',
        'Price before discount',
        'Purchase price',
        'Product ID',
        'Variant ID',
      ],
      ...rows.map((row) => [
        row.name,
        row.variant,
        row.category,
        row.price,
        row.compare_at_price,
        row.cost_price,
        row.id,
        row.variant_id || '',
      ]),
    ];
    const help = [
      ['How to update prices with this file'],
      [
        '1. Change the numbers in the Price, Price before discount or Purchase price columns. Whole rupees only.',
      ],
      [
        '2. Do not change or delete the Product ID and Variant ID columns: they tell the store which item a row is.',
      ],
      [
        '3. A cell you leave empty is left as it is. You can delete the rows you do not want to change.',
      ],
      [
        '4. Type none in Price before discount or Purchase price to remove it. Type same in a variant’s Price to use the product price.',
      ],
      [
        '5. Save the file as .xlsx, then in the store press Update prices, Upload Excel. You will see every change before anything is saved.',
      ],
    ];
    downloadBlob(
      makeXlsx([
        { name: 'Prices', rows: sheet, widths: [34, 18, 18, 12, 22, 16, 38, 38] },
        { name: 'Read me', rows: help, widths: [110], bold: true },
      ]),
      `prices-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  };
  const upload = async (currentFile) => {
    if (!currentFile) return;
    if (!/\.xlsx$/i.test(currentFile.name))
      return toast(
        'That is not an .xlsx file. In Excel use File → Save As → Excel Workbook (.xlsx).',
      );
    if (currentFile.size > MAX_BYTES) return toast('The file is larger than 5 MB.');
    setBusy('read');
    try {
      const book = await readWorkbook(currentFile);
      const name = Object.keys(book).find((key) => /prices/i.test(key)) || Object.keys(book)[0];
      const list = book[name] || [];
      const index = new Map(rows.map((row) => [rk(row), row]));
      const next = {};
      let missing = 0;
      let rowsRead = 0;
      for (const line of list) {
        const id = show(line.product_id).trim();
        const result = index.get(`${id}|${show(line.variant_id).trim()}`);
        if (!id || !result) {
          missing++;
          continue;
        }
        rowsRead++;
        for (const [item, key] of [
          ['price', 'price'],
          ['compare_at_price', 'price_before_discount'],
          ['cost_price', 'purchase_price'],
        ]) {
          const raw = line[key];
          if (raw === undefined || raw === '' || raw === null) continue; // empty = leave as it is
          const word = String(raw).trim().toLowerCase();
          const other = word === 'none' || word === 'same' ? '' : String(raw).trim();
          if (other === show(result[item])) continue;
          next[rk(result)] = { ...next[rk(result)], [item]: other };
        }
      }
      setEdits(next);
      setReview(null);
      setOnlyChanged(true);
      const number = Object.keys(next).length;
      toast(
        `${rowsRead} row${rowsRead === 1 ? '' : 's'} read: ${number ? `${number} with a change` : 'no changes'}.${missing ? ` ${missing} row${missing === 1 ? ' was' : 's were'} skipped (no matching Product ID).` : ''}${number ? ' Press Review and save.' : ''}`,
      );
    } catch {
      toast('Could not read that file. Use the file you downloaded here, saved as .xlsx.');
    }
    setBusy('');
    if (file.current) file.current.value = '';
  };

  // ---- check, then save ----
  const changes = () =>
    Object.entries(edits).map(([key, fields]) => {
      const [product_id, variant_id] = key.split('|');
      return { product_id, variant_id: variant_id || undefined, ...fields };
    });
  const check = async () => {
    setBusy('check');
    setError('');
    try {
      setReview(await adminApi.prices.check({ changes: changes() }));
    } catch (failure) {
      setError(failure.message);
    }
    setBusy('');
  };
  const save = async () => {
    setBusy('save');
    setError('');
    try {
      const res = await adminApi.prices.save({ changes: changes() });
      if (!res.applied) {
        setReview(res);
        toast('Nothing was saved. Fix the problems listed first.');
      } else {
        const { products, variants } = res.counts;
        toast(
          `Prices updated: ${[products && `${products} product${products === 1 ? '' : 's'}`, variants && `${variants} variant${variants === 1 ? '' : 's'}`].filter(Boolean).join(' and ')}.`,
        );
        setEdits({});
        setReview(null);
        setOnlyChanged(false);
        await load();
      }
    } catch (failure) {
      setError(failure.message);
    }
    setBusy('');
  };
  const discard = () => {
    setEdits({});
    setReview(null);
    setOnlyChanged(false);
  };

  return (
    <>
      <PageHeader
        title="Update prices"
        subtitle="Change prices in the list below, change many at once, or use an Excel file. You see every change before it is saved."
      >
        <Button variant="ghost" size="sm" to="/admin/products">
          Back to products
        </Button>
        <Button variant="ghost" size="sm" onClick={download} disabled={!rows}>
          <Icon name="download" /> Download Excel
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => file.current?.click()}
          disabled={!rows || busy === 'read'}
        >
          <Icon name="upload" /> Upload Excel
        </Button>
        <input
          ref={file}
          type="file"
          accept=".xlsx"
          hidden
          onChange={(event) => upload(event.target.files?.[0])}
        />
      </PageHeader>
      <ErrorMessage message={error} />

      <section className="card pl-tools" aria-label="Change many prices">
        <h2 className="card-title">Change all the prices shown</h2>
        <div className="pl-tool-row">
          <Select
            label="Increase or decrease"
            value={tool.dir}
            onChange={(other) => setTool({ ...tool, dir: other })}
            options={[
              { value: 'up', label: 'Increase by' },
              { value: 'down', label: 'Decrease by' },
            ]}
          />
          <input
            className="pl-num"
            inputMode="decimal"
            placeholder="e.g. 10"
            aria-label="Amount"
            value={tool.amount}
            onChange={(event) => setTool({ ...tool, amount: event.target.value })}
          />
          <Select
            label="Percent or rupees"
            value={tool.unit}
            onChange={(other) => setTool({ ...tool, unit: other })}
            options={[
              { value: 'percent', label: '%' },
              { value: 'rupees', label: 'Rs.' },
            ]}
          />
          <Select
            label="Round to"
            value={tool.round}
            onChange={(other) => setTool({ ...tool, round: other })}
            options={[
              { value: '1', label: 'Round to the nearest Rs. 1' },
              { value: '5', label: 'Round to the nearest Rs. 5' },
              { value: '10', label: 'Round to the nearest Rs. 10' },
              { value: '50', label: 'Round to the nearest Rs. 50' },
              { value: '100', label: 'Round to the nearest Rs. 100' },
            ]}
          />
          <Button size="sm" variant="ghost" onClick={applyBulk} disabled={!rows}>
            Apply to {bulkTargets.length} price{bulkTargets.length === 1 ? '' : 's'}
          </Button>
        </div>
        <p className="muted small">
          It works from the prices in the store and replaces what you typed for the prices shown. It
          changes the products and variants currently shown (
          {query ? 'search results' : 'everything'}). Nothing is saved until you review it.
        </p>
      </section>

      <Toolbar
        value={query}
        onSearch={setQuery}
        placeholder="Search by product, variant or category…"
        summary={rows ? `${shown.length} of ${rows.length} rows` : ''}
      >
        <label className="pl-check">
          <input
            type="checkbox"
            checked={showCost}
            onChange={(event) => setShowCost(event.target.checked)}
          />{' '}
          Show purchase prices
        </label>
        <label className="pl-check">
          <input
            type="checkbox"
            checked={onlyChanged}
            onChange={(event) => setOnlyChanged(event.target.checked)}
          />{' '}
          Only changed
        </label>
      </Toolbar>

      {review && (
        <section className="card pl-review" aria-live="polite">
          <h2 className="card-title">Check before saving</h2>
          {review.errors.length > 0 && (
            <Callout tone="danger" title="Nothing can be saved yet">
              <ul>
                {review.errors.map((failure, index) => (
                  <li key={index}>
                    <b>{failure.name}:</b> {failure.message}
                  </li>
                ))}
              </ul>
            </Callout>
          )}
          {review.warnings.length > 0 && (
            <Callout tone="warn" title="Please look at these">
              <ul>
                {review.warnings.map((warning, index) => (
                  <li key={index}>
                    <b>{warning.name}:</b> {warning.message}
                  </li>
                ))}
              </ul>
            </Callout>
          )}
          {review.preview.length ? (
            <div className="pl-scroll">
              <table className="pl-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>What</th>
                    <th className="r">Now</th>
                    <th className="r">New</th>
                  </tr>
                </thead>
                <tbody>
                  {review.preview.map((item, index) => (
                    <tr key={index}>
                      <td>
                        {item.name}
                        {item.variant && <span className="muted"> · {item.variant}</span>}
                      </td>
                      <td>{FIELD_NAME[item.field]}</td>
                      <td className="r">{item.from == null ? 'none' : formatPrice(item.from)}</td>
                      <td className="r">
                        <b>{item.to == null ? 'none' : formatPrice(item.to)}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">Nothing would change.</p>
          )}
          {review.more > 0 && <p className="muted small">…and {review.more} more changes.</p>}
          <div className="pl-actions">
            <Button variant="ghost" onClick={() => setReview(null)}>
              Back to editing
            </Button>
            <Button
              onClick={save}
              loading={busy === 'save'}
              disabled={review.errors.length > 0 || !review.preview.length}
            >
              Save {review.counts.products + review.counts.variants} change
              {review.counts.products + review.counts.variants === 1 ? '' : 's'}
            </Button>
          </div>
        </section>
      )}

      {!rows && !error ? (
        <TableSkeleton />
      ) : (
        <div className="pl-list" role="table" aria-label="Prices">
          <div className="pl-head" role="row">
            <span role="columnheader">Product</span>
            {FIELDS.filter(([item]) => item !== 'cost_price' || showCost).map(([item, line]) => (
              <span key={item} role="columnheader" className="r">
                {line}
              </span>
            ))}
          </div>
          {shown.map((item) => {
            const mine = edits[rk(item)] || {};
            return (
              <div
                key={rk(item)}
                role="row"
                className={`pl-row${item.variant_id ? ' is-variant' : ''}${Object.keys(mine).length ? ' changed' : ''}${item.active ? '' : ' hidden-product'}`}
              >
                <div className="pl-name" role="cell">
                  <b>{item.variant_id ? item.variant : item.name}</b>
                  <span className="muted small">
                    {item.variant_id
                      ? 'uses the product price unless filled in'
                      : item.category || 'No category'}
                    {!item.variant_id && !item.active ? ' · hidden' : ''}
                  </span>
                </div>
                {FIELDS.filter(([entry]) => entry !== 'cost_price' || showCost).map(
                  ([entry, line]) => (
                    <label key={entry} className="pl-cell" role="cell">
                      <span className="pl-label">{line}</span>
                      {item.tba ? (
                        <span className="muted small">
                          {entry === 'price' ? 'To be announced' : ''}
                        </span>
                      ) : item.variant_id && entry === 'compare_at_price' ? (
                        <span className="muted small">—</span>
                      ) : (
                        <input
                          className={`pl-num${mine[entry] !== undefined ? ' edited' : ''}`}
                          inputMode="numeric"
                          aria-label={`${line} of ${item.variant_id ? `${item.name}, ${item.variant}` : item.name}`}
                          placeholder={
                            item.variant_id && entry === 'price' ? show(shownPrice(rows, item)) : ''
                          }
                          value={value(item, entry)}
                          onChange={(event) => {
                            setReview(null);
                            setEdit(item, entry, event.target.value);
                          }}
                        />
                      )}
                    </label>
                  ),
                )}
              </div>
            );
          })}
          {rows && !shown.length && (
            <p className="muted pl-empty">
              {onlyChanged
                ? 'No changes yet.'
                : query
                  ? `Nothing matches “${query}”.`
                  : 'There are no products yet.'}
            </p>
          )}
        </div>
      )}

      <div className={`savebar${changedCount ? ' dirty' : ''}`}>
        <span className="savebar-state">
          {changedCount ? (
            <>
              <i className="dot-live" /> {changedCount} item{changedCount === 1 ? '' : 's'} changed,
              not saved
            </>
          ) : (
            'No changes yet'
          )}
        </span>
        <div className="savebar-actions">
          {changedCount > 0 && (
            <Button variant="ghost" onClick={discard}>
              Discard
            </Button>
          )}
          <Button onClick={check} loading={busy === 'check'} disabled={!changedCount}>
            Review and save
          </Button>
        </div>
      </div>
    </>
  );
}

// the price a variant uses when its own box is empty: its product's
const shownPrice = (rows, result) =>
  rows.find((row) => row.id === result.id && !row.variant_id)?.price;
