const LABELS = {
  categories: 'Categories',
  filters: 'Filters',
  products: 'Products',
  branches: 'Branches',
  cashiers: 'Cashiers',
  pharmacists: 'Pharmacists',
  staff: 'Branch staff',
  promotions: 'Promotions',
  coupons: 'Coupons',
};

function Counts({ summary }) {
  return (
    <div className="imp-counts">
      {Object.entries(LABELS).map(
        ([key, label]) =>
          summary[key] && (
            <div key={key} className="imp-count">
              <b>{label}</b>
              <span>
                {summary[key].new} new · {summary[key].updated} updated
              </span>
            </div>
          ),
      )}
      <div className="imp-count">
        <b>Variants</b>
        <span>{summary.variants ?? 0}</span>
      </div>
      <div className="imp-count">
        <b>Store look</b>
        <span>{summary.store ? 'updated' : 'unchanged'}</span>
      </div>
    </div>
  );
}

const where = (match) =>
  typeof match === 'string'
    ? match
    : [match.sheet, match.row ? `row ${match.row}` : '', match.message || match.text]
        .filter(Boolean)
        .join(' · ');

export default function ImportReport({ report }) {
  const errors = report.errors || [];
  const warnings = report.warnings || [];
  return (
    <div className="card imp-report">
      <h2 className="card-title">
        {report.applied
          ? 'Import complete'
          : errors.length
            ? 'Please fix these first'
            : 'Looks good'}
      </h2>
      {report.summary && <Counts summary={report.summary} />}
      {errors.length > 0 && (
        <div className="imp-list imp-err">
          <h3>
            {errors.length} problem{errors.length > 1 ? 's' : ''}
          </h3>
          <ul>
            {errors.map((error, index) => (
              <li key={index}>{where(error)}</li>
            ))}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="imp-list imp-warn">
          <h3>
            {warnings.length} note{warnings.length > 1 ? 's' : ''}
          </h3>
          <ul>
            {warnings.map((warning, index) => (
              <li key={index}>{where(warning)}</li>
            ))}
          </ul>
        </div>
      )}
      {!errors.length && !report.applied && (
        <p className="muted">Nothing has been changed yet. Press “Import now”.</p>
      )}
    </div>
  );
}
