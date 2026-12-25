import Icon from '../../../shared/components/ui/Icon.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';

// Search box + filters/actions above a list.
export default function Toolbar({
  value,
  onSearch,
  placeholder = 'Search…',
  children,
  summary,
  searchTestId,
}) {
  return (
    <div className="toolbar">
      {onSearch && (
        <div className="tb-search">
          <Icon name="search" />
          <input
            type="search"
            maxLength={limits.search}
            value={value}
            onChange={(event) => onSearch(event.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
            data-testid={searchTestId}
          />
          {value && (
            <button
              type="button"
              className="tb-clear"
              onClick={() => onSearch('')}
              aria-label="Clear search"
            >
              <Icon name="close" />
            </button>
          )}
        </div>
      )}
      {children && <div className="tb-actions">{children}</div>}
      {summary && <p className="tb-summary">{summary}</p>}
    </div>
  );
}
