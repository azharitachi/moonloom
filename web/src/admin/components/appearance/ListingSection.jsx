import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import Section from './Section.jsx';

const PRIMARY = 'var(--primary)';
const LINE = 'var(--line)';
const rect = (item, year, entry, element, candidate = LINE) => (
  <rect x={item} y={year} width={entry} height={element} rx="3" fill={candidate} />
);
const WIRES = {
  grid: (
    <svg viewBox="0 0 120 80">
      {[0, 1, 2].map((item) => rect(6 + item * 38, 8, 34, 44))}
      {[0, 1, 2].map((item) => rect(6 + item * 38, 56, 34, 6, 'var(--muted)'))}
    </svg>
  ),
  list: (
    <svg viewBox="0 0 120 80">
      {[0, 1, 2].map((item) => (
        <g key={item}>
          {rect(6, 6 + item * 25, 28, 21)}
          {rect(40, 9 + item * 25, 50, 5, 'var(--muted)')}
          {rect(40, 18 + item * 25, 36, 4)}
        </g>
      ))}
    </svg>
  ),
  magazine: (
    <svg viewBox="0 0 120 80">
      {rect(6, 6, 56, 68, PRIMARY)}
      {rect(68, 6, 24, 32)}
      {rect(96, 6, 18, 32)}
      {rect(68, 42, 24, 32)}
      {rect(96, 42, 18, 32)}
    </svg>
  ),
  masonry: (
    <svg viewBox="0 0 120 80">
      {rect(6, 6, 34, 44)}
      {rect(44, 16, 34, 34)}
      {rect(82, 6, 32, 44)}
      {rect(6, 56, 34, 20)}
      {rect(44, 56, 34, 20)}
      {rect(82, 56, 32, 20)}
    </svg>
  ),
  showcase: (
    <svg viewBox="0 0 120 80">
      {rect(10, 6, 48, 58)}
      {rect(62, 6, 48, 58)}
      {rect(22, 70, 24, 4, 'var(--muted)')}
      {rect(74, 70, 24, 4, 'var(--muted)')}
    </svg>
  ),
  compact: (
    <svg viewBox="0 0 120 80">
      {[0, 1, 2, 3, 4].map((item) => rect(4 + item * 23, 8, 20, 20))}
      {[0, 1, 2, 3, 4].map((item) => rect(4 + item * 23, 34, 20, 20))}
      {[0, 1, 2, 3, 4].map((item) => rect(4 + item * 23, 60, 20, 16))}
    </svg>
  ),
};
const OPTIONS = [
  ['grid', 'Grid', 'Classic product grid. Works for any store.'],
  ['list', 'Detailed list', 'Photo + description + sizes in rows. Best for comparing.'],
  ['magazine', 'Magazine', 'First product featured big, others around it.'],
  ['masonry', 'Staggered', 'Alternating photo heights, editorial feel.'],
  ['showcase', 'Showcase', 'Large, centred cards with lots of space.'],
  ['compact', 'Compact', 'Dense small cards for large catalogues.'],
];

export default function ListingSection({ cfg, set, fold }) {
  const { listing } = cfg;
  return (
    <Section
      {...fold}
      title="Product listing"
      hint="How products are laid out on the Shop page, search results and home rows."
    >
      <div className="layouts">
        {OPTIONS.map(([value, label, text]) => (
          <button
            type="button"
            key={value}
            className="layout-opt"
            aria-pressed={listing.style === value}
            onClick={() => set(['listing', 'style'], value)}
          >
            {WIRES[value]}
            <strong>{label}</strong>
            <span className="muted">{text}</span>
          </button>
        ))}
      </div>
      <div>
        <span className="field-label">Shop page heading</span>
        <Segmented
          value={listing.header}
          onChange={(value) => set(['listing', 'header'], value)}
          options={[
            { value: 'plain', label: 'Plain' },
            { value: 'banner', label: 'Coloured band' },
          ]}
        />
      </div>
      <div className="asec-row">
        <span>
          <b>Let shoppers switch view</b>
          <small>Grid / list buttons on the Shop page</small>
        </span>
        <Switch
          label="View switch"
          checked={listing.switcher}
          onChange={(value) => set(['listing', 'switcher'], value)}
        />
      </div>
    </Section>
  );
}
