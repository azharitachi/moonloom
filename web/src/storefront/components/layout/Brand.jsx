import { Link } from 'react-router-dom';
import { useSite } from '../../../shared/hooks/useSettings.js';

// Store logo: uploaded image, or the brand mark + name.
export default function Brand({ className = 'logo', light }) {
  const { brand } = useSite();
  return (
    <Link
      to="/"
      className={className}
      aria-label={brand.name}
      style={
        light && document.documentElement.dataset.footer !== 'light' ? { color: '#fff' } : undefined
      }
    >
      {brand.logo_url ? (
        <img className="logo-img" src={brand.logo_url} alt="" />
      ) : (
        <span className="logo-mark">{brand.mark}</span>
      )}
      {(brand.show_name || !brand.logo_url) && <span>{brand.name}</span>}
    </Link>
  );
}
