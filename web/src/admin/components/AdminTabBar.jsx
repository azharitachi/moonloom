import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import ModeToggle from '../../shared/components/ui/ModeToggle.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import { mainLinks, moreLinks } from './adminLinks.js';
import { useFeatures } from '../../shared/hooks/useSettings.js';
import { useAccess } from '../hooks/useAccess.jsx';

// Phone navigation: four main sections + a "More" sheet for the rest.
export default function AdminTabBar({ onLogout }) {
  const [more, setMore] = useState(false);
  const features = useFeatures();
  const access = useAccess();
  return (
    <>
      <nav className="tabbar admin-tabs hide-desktop" aria-label="Admin sections">
        {mainLinks(access).map(([to, label, icon, end]) => (
          <NavLink key={to} to={to} end={end} className="tab">
            <Icon name={icon} />
            <span>{label}</span>
          </NavLink>
        ))}
        <button className="tab tab-btn" onClick={() => setMore(true)}>
          <Icon name="more" />
          <span>More</span>
        </button>
      </nav>
      <Sheet open={more} onClose={() => setMore(false)} title="More">
        <nav className="more-grid" onClick={() => setMore(false)}>
          {moreLinks(features, access).map(([to, label, icon, , desc]) => (
            <Link key={to} to={to} className="more-item">
              <span className="more-ic">
                <Icon name={icon} />
              </span>
              <span>
                <b>{label}</b>
                <small>{desc}</small>
              </span>
            </Link>
          ))}
          <Link to="/" className="more-item">
            <span className="more-ic">
              <Icon name="store" />
            </span>
            <span>
              <b>View store</b>
              <small>Open the shop as a customer</small>
            </span>
          </Link>
        </nav>
        <ModeToggle className="btn btn-ghost btn-block" label />
        <button className="btn btn-danger btn-block" style={{ marginTop: 14 }} onClick={onLogout}>
          <Icon name="logout" /> Log out
        </button>
      </Sheet>
    </>
  );
}
