import { useWishlist } from '../../context/WishlistContext.jsx';

// Save-for-later heart. Safe inside a card link: it stops the click from opening the product.
export default function HeartButton({ productId, className = '' }) {
  const { has, toggle } = useWishlist();
  const on = has(productId);
  return (
    <button
      type="button"
      className={`heart${on ? ' on' : ''} ${className}`}
      aria-pressed={on}
      aria-label={on ? 'Remove from saved items' : 'Save for later'}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        toggle(productId);
      }}
    >
      <svg viewBox="0 0 24 24" className="icon" aria-hidden="true">
        <path d="M12 20.5s-7.5-4.6-9.2-9.3C1.6 7.9 3.6 4.8 6.8 4.8c1.9 0 3.5 1 5.2 3 1.7-2 3.3-3 5.2-3 3.2 0 5.2 3.1 4 6.4-1.7 4.7-9.2 9.3-9.2 9.3z" />
      </svg>
    </button>
  );
}
