import Field from '../../../shared/components/ui/Field.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import SlidesEditor from './SlidesEditor.jsx';
import ImageField from './ImageField.jsx';
import VideoField from '../VideoField.jsx';
import Section from './Section.jsx';

function Cta({ label, cta, onChange }) {
  return (
    <div className="row-2">
      <Field
        label={`${label} text`}
        hint="The words on the button."
        example="Shop now"
        value={cta.label}
        maxLength={30}
        onChange={(event) => onChange({ ...cta, label: event.target.value })}
      />
      <Field
        label={`${label} link`}
        maxLength={300}
        hint="A page on your store the button opens."
        example="/shop"
        value={cta.link}
        placeholder="/shop?sale=1"
        onChange={(event) => onChange({ ...cta, link: event.target.value })}
      />
    </div>
  );
}

export default function HeroSection({ cfg, set, fold }) {
  const { hero } = cfg;
  return (
    <Section {...fold} title="Home page banner">
      <div className="asec-row">
        <span>
          <b>Show banner</b>
          <small>The large banner at the top of the home page.</small>
        </span>
        <Switch
          label="Show banner"
          checked={hero.enabled}
          onChange={(value) => set(['hero', 'enabled'], value)}
        />
      </div>
      {hero.enabled && (
        <>
          {cfg.layout === 'focus' && (
            <Field
              label="Hero product"
              hint="The product shown beside the words. Use the last part of its page address."
              example="satin-night-robe"
              value={hero.product}
              maxLength={100}
              onChange={(event) =>
                set(
                  ['hero', 'product'],
                  event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''),
                )
              }
            />
          )}
          <Field
            label="Small heading"
            hint="A short line above the headline."
            example="New season"
            value={hero.kicker}
            maxLength={40}
            onChange={(event) => set(['hero', 'kicker'], event.target.value)}
          />
          <Field
            label="Headline"
            hint="The main message. Keep it short and bold."
            example="Sleep softer tonight"
            value={hero.title}
            maxLength={80}
            onChange={(event) => set(['hero', 'title'], event.target.value)}
          />
          <Field label="Description">
            <textarea
              rows="2"
              maxLength={200}
              value={hero.text}
              onChange={(event) => set(['hero', 'text'], event.target.value)}
            />
          </Field>
        </>
      )}
    </Section>
  );
}

// Picture, video, buttons and slides for the banner: nothing here is needed for a good banner.
export function HeroExtras({ cfg, set, fold }) {
  const { hero } = cfg;
  if (!hero.enabled) return null;
  return (
    <Section
      {...fold}
      title="Banner picture, video, buttons & slides"
      hint="Optional. Add a background picture or video, two buttons, or extra slides."
    >
      <ImageField
        label="Background image (optional)"
        value={hero.image_url}
        onChange={(value) => set(['hero', 'image_url'], value)}
        hint="Wide image, 1600×700 or similar. Leave empty for a colour gradient."
      />
      <VideoField
        label="Background video (optional)"
        value={hero.video_url || ''}
        onChange={(value) => set(['hero', 'video_url'], value)}
        hint="A short silent clip that loops behind the words. Upload up to 25 MB, or paste a YouTube or Vimeo link. The image above shows while it loads and for shoppers who turned animations off. The slim Grid and Category sidebar home styles show the image only."
      />
      <Cta
        label="Button 1"
        cta={hero.primary_cta}
        onChange={(value) => set(['hero', 'primary_cta'], value)}
      />
      <Cta
        label="Button 2"
        cta={hero.secondary_cta}
        onChange={(value) => set(['hero', 'secondary_cta'], value)}
      />
      <SlidesEditor
        slides={hero.slides || []}
        onChange={(value) => set(['hero', 'slides'], value)}
      />
      {(hero.slides || []).length > 0 && (
        <div className="asec-row">
          <span>
            <b>Auto-play slides</b>
            <small>Slides change by themselves every few seconds.</small>
          </span>
          <Switch
            label="Auto-play"
            checked={!!hero.autoplay}
            onChange={(value) => set(['hero', 'autoplay'], value)}
          />
        </div>
      )}
    </Section>
  );
}
