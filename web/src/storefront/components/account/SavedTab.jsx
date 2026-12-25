import { accountApi } from '../../api/accountApi.js';
import ProductGrid from '../product/ProductGrid.jsx';
import { EmptyState, Spinner } from '../../../shared/components/ui/Feedback.jsx';
import { useWishlist } from '../../context/WishlistContext.jsx';
import { useFetch } from '../../../shared/hooks/useFetch.js';

export default function SavedTab() {
  const { count } = useWishlist();
  const { data, loading } = useFetch(() => accountApi.wishlist(), [count]);
  if (loading && !data) return <Spinner />;
  const items = data?.items || [];
  if (!items.length)
    return (
      <EmptyState
        icon="tag"
        title="Nothing saved yet"
        text="Tap the heart on any product to keep it here."
        to="/shop"
        action="Browse shop"
      />
    );
  return <ProductGrid products={items} />;
}
