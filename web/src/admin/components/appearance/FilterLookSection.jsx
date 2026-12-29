import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import FilterColors from './FilterColors.jsx';
import Section from './Section.jsx';

// How the filter panel looks to shoppers. Used on the Filters page and inside Appearance.
export default function FilterLookSection({ cfg, set, title = 'Filter panel look', fold }) {
  const { filter_ui } = cfg;
  return (
    <Section
      {...fold}
      title={title}
      hint="On phones filters always open in a bottom sheet. These apply to desktop and tablets."
    >
      <div>
        <span className="field-label">Position</span>
        <Segmented
          value={filter_ui.position}
          onChange={(value) => set(['filter_ui', 'position'], value)}
          options={[
            { value: 'side', label: 'Left sidebar' },
            { value: 'top', label: 'Bar on top' },
          ]}
        />
      </div>
      {filter_ui.position === 'side' && (
        <div>
          <span className="field-label">Sidebar style</span>
          <Segmented
            value={filter_ui.style}
            onChange={(value) => set(['filter_ui', 'style'], value)}
            options={[
              { value: 'card', label: 'Boxed' },
              { value: 'plain', label: 'Plain' },
            ]}
          />
        </div>
      )}
      <FilterColors cfg={cfg} set={set} />
      <div>
        <span className="field-label">Spacing</span>
        <Segmented
          value={filter_ui.density}
          onChange={(value) => set(['filter_ui', 'density'], value)}
          options={[
            { value: 'comfortable', label: 'Comfortable' },
            { value: 'compact', label: 'Compact' },
          ]}
        />
      </div>
      {filter_ui.position === 'side' && (
        <div>
          <span className="field-label">Sections open at first</span>
          <Segmented
            value={String(filter_ui.open_first)}
            onChange={(value) => set(['filter_ui', 'open_first'], Number(value))}
            options={[0, 1, 2, 3, 5, 10].map((item) => ({
              value: String(item),
              label: item === 0 ? 'None' : item === 10 ? 'All' : String(item),
            }))}
          />
        </div>
      )}
      <div className="asec-row">
        <span>
          <b>Show product counts</b>
          <small>e.g. “Cotton 12”</small>
        </span>
        <Switch
          label="Show counts"
          checked={filter_ui.show_counts}
          onChange={(value) => set(['filter_ui', 'show_counts'], value)}
        />
      </div>
    </Section>
  );
}
