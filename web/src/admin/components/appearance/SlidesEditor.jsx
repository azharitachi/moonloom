import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import ImageField from './ImageField.jsx';

const BLANK = {
  kicker: '',
  title: 'New slide',
  text: '',
  image_url: '',
  primary_cta: { label: 'Shop now', link: '/shop' },
  secondary_cta: { label: '', link: '/shop' },
};

// Extra banner slides (up to 3 more). The main banner above is slide 1.
export default function SlidesEditor({ slides, onChange }) {
  const upd = (index, patch) =>
    onChange(
      slides.map((slide, position) => (position === index ? { ...slide, ...patch } : slide)),
    );
  return (
    <div className="stack" style={{ gap: 10 }}>
      <span className="field-label">More slides (optional)</span>
      {slides.map((slide, index) => (
        <div className="sec-row" key={index}>
          <div className="row between">
            <strong>Slide {index + 2}</strong>
            <button
              type="button"
              className="icon-btn"
              onClick={() => onChange(slides.filter((_, position) => position !== index))}
              aria-label="Remove slide"
            >
              <Icon name="trash" />
            </button>
          </div>
          <Field
            label="Headline"
            hint="The main message. Keep it short and bold."
            example="Sleep softer tonight"
            value={slide.title}
            maxLength={80}
            onChange={(event) => upd(index, { title: event.target.value })}
          />
          <Field label="Description">
            <textarea
              rows="2"
              maxLength={200}
              value={slide.text}
              onChange={(event) => upd(index, { text: event.target.value })}
            />
          </Field>
          <ImageField
            label="Image"
            value={slide.image_url}
            onChange={(value) => upd(index, { image_url: value })}
          />
          <div className="row-2">
            <Field
              label="Button text"
              hint="The words on the button."
              example="Shop now"
              value={slide.primary_cta.label}
              maxLength={30}
              onChange={(event) =>
                upd(index, { primary_cta: { ...slide.primary_cta, label: event.target.value } })
              }
            />
            <Field
              label="Button link"
              maxLength={300}
              hint="A page on your store the button opens."
              example="/shop"
              value={slide.primary_cta.link}
              onChange={(event) =>
                upd(index, { primary_cta: { ...slide.primary_cta, link: event.target.value } })
              }
            />
          </div>
        </div>
      ))}
      {slides.length < 3 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onChange([...slides, BLANK])}
        >
          <Icon name="plus" /> Add slide
        </Button>
      )}
    </div>
  );
}
