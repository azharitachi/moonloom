import FilterSection from './FilterSection.jsx';

export default function FilterPanel({ facets, params, apply }) {
  return (
    <div className="filter-panel">
      {facets.map((facet, index) => (
        <FilterSection key={facet.id} facet={facet} index={index} params={params} apply={apply} />
      ))}
    </div>
  );
}
