import Icon from '../../../shared/components/ui/Icon.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import ViewSwitch from './ViewSwitch.jsx';

const SORT_OPTIONS = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'newest', label: 'Newest first' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'top_rated', label: 'Top rated' },
  { value: 'most_reviewed', label: 'Most reviewed' },
  { value: 'name', label: 'Name A–Z' },
];

// Sticky strip under the header: Filters button (phones), result count, view switch, sort.
export default function FilterBar({ total, activeCount, sort, onSort, onOpenFilters, view }) {
  return (
    <div className="filterbar">
      <button type="button" className="btn btn-ghost btn-sm hide-desktop" onClick={onOpenFilters}>
        <Icon name="filter" /> Filters
        {activeCount > 0 && <span className="fsec-count">{activeCount}</span>}
      </button>
      <span className="muted grow hide-mobile">
        Showing <strong>{total}</strong> product{total === 1 ? '' : 's'}
      </span>
      <span className="grow hide-desktop" />
      {view?.switcher && <ViewSwitch isList={view.isList} onChoose={view.choose} />}
      <Select compact label="Sort by" value={sort} onChange={onSort} options={SORT_OPTIONS} />
    </div>
  );
}
