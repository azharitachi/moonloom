import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { RailView } from '../home/ProductRail.jsx';

// Products like this one: same category, filters, price range and words in the name.
export default function Similar({ slug }) {
  const { data, loading } = useFetch(() => catalogApi.similar(slug), [slug]);
  return <RailView title="Similar products" data={data} loading={loading} testid="similar" />;
}
