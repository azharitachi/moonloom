import { useEffect } from 'react';
import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { visitorId } from '../../lib/visitor.js';
import { RailView } from '../home/ProductRail.jsx';

// Reports this product page as viewed, then shows what other visitors looked at too.
export default function AlsoViewed({ slug }) {
  useEffect(() => {
    const currentVisitorId = visitorId();
    if (currentVisitorId) catalogApi.view(slug, currentVisitorId).catch(() => {});
  }, [slug]);
  const { data, loading } = useFetch(() => catalogApi.alsoViewed(slug), [slug]);
  // with no shared views yet the API tops up from the category; "Similar products" already covers that, so show nothing
  if (data && (!data.items.length || !data.viewed)) return null;
  return (
    <RailView
      title="People who viewed this also viewed"
      data={data}
      loading={loading}
      testid="also-viewed"
    />
  );
}
