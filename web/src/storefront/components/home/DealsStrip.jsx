import { Link } from 'react-router-dom';
import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { offerText } from '../../pages/DealsPage.jsx';

// A slim banner under the hero, only while something is live.
export default function DealsStrip() {
  const { data } = useFetch(() => catalogApi.deals().catch(() => null), []);
  if (!data) return null;
  const all = [...data.promotions, ...data.bundles.map((bundle) => ({ ...bundle, bundle: true }))];
  if (!all.length) return null;
  return (
    <Link to="/deals" className="deals-strip">
      <strong>{all.length === 1 ? all[0].name : `${all.length} offers live`}</strong>
      <span>
        {all.length === 1 && !all[0].bundle
          ? offerText(all[0])
          : all
              .slice(0, 2)
              .map((item) => item.name)
              .join(' · ')}
      </span>
      <span className="deal-cta">See offers →</span>
    </Link>
  );
}
