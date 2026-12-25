import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import ImageField from './ImageField.jsx';

// Up to three promo tiles shown side by side on the home page.
export default function BannersEditor({ items, onChange }) {
  const upd = (index, patch) =>
    onChange(items.map((item, position) => (position === index ? { ...item, ...patch } : item)));
  return (
    <div className="stack" style={{ gap: 10 }}>
      {items.map((item, index) => (
        <div className="sec-row" key={index}>
          <div className="row between">
            <strong>Banner {index + 1}</strong>
            <button
              type="button"
              className="icon-btn"
              onClick={() => onChange(items.filter((_, position) => position !== index))}
              aria-label="Remove banner"
            >
              <Icon name="trash" />
            </button>
          </div>
          <Field
            label="Title"
            hint="The big text on the banner."
            example="Eid collection"
            value={item.title}
            maxLength={50}
            onChange={(event) => upd(index, { title: event.target.value })}
          />
          <Field
            label="Short text"
            hint="One line under the title."
            example="Up to 30% off festive wear"
            value={item.text}
            maxLength={90}
            onChange={(event) => upd(index, { text: event.target.value })}
          />
          <ImageField
            label="Image"
            value={item.image_url}
            onChange={(value) => upd(index, { image_url: value })}
          />
          <div className="row-2">
            <Field
              label="Link"
              maxLength={300}
              hint="Where the banner goes when tapped. A page on your store."
              example="/shop?sale=1"
              value={item.link}
              placeholder="/shop?sale=1"
              onChange={(event) => upd(index, { link: event.target.value })}
            />
            <Field
              label="Button text"
              hint="The words on the button."
              example="Shop now"
              value={item.cta}
              maxLength={24}
              onChange={(event) => upd(index, { cta: event.target.value })}
            />
          </div>
        </div>
      ))}
      {items.length < 3 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() =>
            onChange([
              ...items,
              { title: 'New promo', text: '', image_url: '', link: '/shop', cta: 'Shop now' },
            ])
          }
        >
          <Icon name="plus" /> Add banner
        </Button>
      )}
    </div>
  );
}
