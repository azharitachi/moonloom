import { Link } from 'react-router-dom';
import { useSettings } from '../../../shared/hooks/useSettings.js';
import { fillTokens } from '../../../shared/lib/siteStore.js';
import Brand from './Brand.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';

const isExternal = (url) => /^(https?:|tel:|mailto:)/.test(url);

function FootLink({ l: line }) {
  return isExternal(line.url) ? (
    <a href={line.url}>{line.label}</a>
  ) : (
    <Link to={line.url}>{line.label}</Link>
  );
}

export default function Footer() {
  const currentUseSettings = useSettings();
  const { footer: item, brand, nav } = currentUseSettings.site;
  const about = item.about || brand.tagline;
  const shopLinks = [{ label: 'All products', url: '/shop' }];
  if (nav.show_new) shopLinks.push({ label: nav.new_label, url: '/shop?sort=newest' });
  if (nav.show_sale) shopLinks.push({ label: nav.sale_label, url: '/shop?sale=1' });
  const help = [
    ...(currentUseSettings.appointments
      ? [
          { label: 'Book an appointment', url: '/book' },
          { label: 'My appointments', url: '/appointments' },
        ]
      : []),
    { label: 'Contact us', url: '/contact' },
    { label: 'Track your order', url: '/track' },
    { label: 'My account', url: '/shopper' },
    ...item.links,
  ];
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div className="footer-about">
          <Brand light />
          {about && <p>{about}</p>}
        </div>
        {!currentUseSettings.appointmentsOnly && (
          <div className="footer-col">
            <h4>Shop</h4>
            {shopLinks.map((shopLink) => (
              <FootLink key={shopLink.url} l={shopLink} />
            ))}
          </div>
        )}
        <div className="footer-col">
          <h4>Help</h4>
          {help.map((entry) => (
            <FootLink key={entry.label + entry.url} l={entry} />
          ))}
        </div>
        <div className="footer-col">
          <h4>Get in touch</h4>
          {item.phone && (
            <a href={`tel:${item.phone}`}>
              <Icon name="phone" /> {item.phone}
            </a>
          )}
          {item.email && (
            <a href={`mailto:${item.email}`}>
              <Icon name="mail" /> {item.email}
            </a>
          )}
          {item.address && (
            <span>
              <Icon name="pin" /> {item.address}
            </span>
          )}
          {item.hours && (
            <span>
              <Icon name="clock" /> {item.hours}
            </span>
          )}
          {currentUseSettings.freeShippingOver > 0 && (
            <span>
              <Icon name="truck" /> {fillTokens('Free delivery over {freeShipping}')}
            </span>
          )}
        </div>
      </div>
      <div className="container footer-bar">
        <span>
          © {new Date().getFullYear()} {brand.name}
        </span>
        <Link to="/admin">Staff login</Link>
      </div>
    </footer>
  );
}
