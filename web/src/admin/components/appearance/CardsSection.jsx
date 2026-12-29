import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import Section from './Section.jsx';

export default function CardsSection({ cfg, set, fold }) {
  const { cards } = cfg;
  return (
    <Section
      {...fold}
      title="Product cards"
      hint="How products look in grids, rows and search results."
    >
      <div>
        <span className="field-label">Card style</span>
        <Segmented
          value={cards.style}
          onChange={(value) => set(['cards', 'style'], value)}
          options={[
            { value: 'clean', label: 'Clean' },
            { value: 'bordered', label: 'Outlined' },
            { value: 'shadow', label: 'Raised' },
          ]}
        />
      </div>
      <div>
        <span className="field-label">Photo shape</span>
        <Segmented
          value={cards.ratio}
          onChange={(value) => set(['cards', 'ratio'], value)}
          options={[
            { value: 'portrait', label: 'Portrait' },
            { value: 'square', label: 'Square' },
            { value: 'landscape', label: 'Landscape' },
          ]}
        />
      </div>
      <div className="asec-row">
        <span>
          <b>Show second photo on hover</b>
          <small>Desktop only</small>
        </span>
        <Switch
          label="Hover swap"
          checked={cards.hover_swap}
          onChange={(value) => set(['cards', 'hover_swap'], value)}
        />
      </div>
      <div className="asec-row">
        <span>
          <b>Colour dots</b>
          <small>Small swatches under the price</small>
        </span>
        <Switch
          label="Colour dots"
          checked={cards.show_swatches}
          onChange={(value) => set(['cards', 'show_swatches'], value)}
        />
      </div>
    </Section>
  );
}
