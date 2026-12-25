import { useState } from 'react';
import EmptyBlock from './ui/EmptyBlock.jsx';

// Table on desktop, stack of cards on phones (pure CSS, driven by data-label).
// columns: [{ key, label, render?(row), primary?, media?, align? }]
// empty: string, or { icon, title, text, action, to, onAction } for a guided empty state
// Enter / Space opens the row; ↑ ↓ Home End move between rows (only when the row itself has focus, not a button inside it)
const rowKeys = (open, row) => (event) => {
  if (event.target !== event.currentTarget) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    open(row);
    return;
  }
  const rows = [...event.currentTarget.parentElement.children];
  const index = rows.indexOf(event.currentTarget);
  const to = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: rows.length - 1 }[event.key];
  if (to !== undefined && rows[to]) {
    event.preventDefault();
    rows[to].focus();
  }
};

// sortable: click a column heading to sort by it (again to reverse). A column sorts by its own `sort(row)` or by row[key].
export default function DataTable({
  columns,
  rows: given,
  onRowClick,
  empty = 'Nothing here yet.',
  sortable = false,
  rowTestId,
}) {
  const [sort, setSort] = useState(null); // { key, dir }
  const col = sort && columns.find((column) => column.key === sort.key);
  const rows = !col
    ? given
    : [...given].sort((left, right) => {
        const get = (result) => (col.sort ? col.sort(result) : result[col.key]);
        const response = get(left);
        const reply = get(right);
        const nil = (value) => value === null || value === undefined || value === '';
        if (nil(response) || nil(reply))
          return nil(response) === nil(reply) ? 0 : nil(response) ? 1 : -1; // empty cells always last
        const item =
          typeof response === 'number' && typeof reply === 'number'
            ? response - reply
            : String(response).localeCompare(String(reply));
        return sort.dir === 'asc' ? item : -item;
      });
  const toggle = (item) =>
    setSort((previousSort) =>
      previousSort?.key === item.key
        ? previousSort.dir === 'desc'
          ? { key: item.key, dir: 'asc' }
          : null
        : { key: item.key, dir: item.align === 'right' ? 'desc' : 'asc' },
    );
  if (!rows.length)
    return typeof empty === 'string' ? <EmptyBlock title={empty} /> : <EmptyBlock {...empty} />;
  const cls = (item) =>
    [
      item.primary && 'cell-primary',
      item.media && 'cell-media',
      item.align === 'right' && 'cell-right',
    ]
      .filter(Boolean)
      .join(' ');
  return (
    <div className="dt-wrap">
      <table className="dt">
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                className={column.align === 'right' ? 'cell-right' : ''}
                aria-sort={
                  sort?.key === column.key
                    ? sort.dir === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : undefined
                }
              >
                {sortable && column.sortable !== false ? (
                  <button type="button" className="dt-sort" onClick={() => toggle(column)}>
                    {column.label}
                    <span aria-hidden="true">
                      {sort?.key === column.key ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}
                    </span>
                  </button>
                ) : (
                  column.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              className={onRowClick ? 'clickable' : ''}
              data-testid={rowTestId}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={onRowClick && (() => onRowClick(row))}
              onKeyDown={onRowClick && rowKeys(onRowClick, row)}
            >
              {columns.map((column) => (
                <td key={column.key} data-label={column.label} className={cls(column)}>
                  {column.render ? column.render(row) : row[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
