import Icon from '../../../shared/components/ui/Icon.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';

// Reusable search input. Used in the header (desktop) and on the search page (phones).
export default function SearchBar({
  value,
  onChange,
  onSubmit,
  placeholder,
  autoFocus,
  className = '',
}) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(value.trim());
      }}
      className={`search-form ${className}`}
      role="search"
    >
      <Icon name="search" />
      <input
        autoFocus={autoFocus}
        maxLength={limits.search}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label="Search products"
        enterKeyHint="search"
      />
    </form>
  );
}
