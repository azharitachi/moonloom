import { Link } from 'react-router-dom';
import { useSettings } from '../../shared/hooks/useSettings.js';

// Shown instead of a stock field in stores with branches: there the branches (or warehouses) hold the stock, not the product.
export default function StockElsewhere() {
  const { warehouses, stock } = useSettings();
  const how = warehouses
    ? 'It is received at a warehouse and moved to branches:'
    : stock
      ? 'It is received at a branch:'
      : 'It is kept per branch:';
  return (
    <p className="field-hint">
      Stock is not set here. {how}{' '}
      <Link to={stock ? '/admin/stock' : '/admin/branches'}>
        {stock ? 'open Stock' : 'open Branches → Stock'}
      </Link>
      . The shop shows the total across your open branches.
    </p>
  );
}
