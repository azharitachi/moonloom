import { useState } from 'react';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import BannersEditor from './BannersEditor.jsx';
import Counter from '../../../shared/components/ui/Counter.jsx';
import Section from './Section.jsx';

const TYPE_LABEL = {
  categories: 'Category shortcuts',
  rail: 'Product row',
  perks: 'Benefits strip',
  banners: 'Promo banners',
  text: 'Text block',
};
const BASE_SOURCES = [
  { value: 'newest', label: 'Newest products' },
  { value: 'sale', label: 'On sale' },
  { value: 'recommended', label: 'Recommended' },
  { value: 'top_rated', label: 'Top rated (best reviews)' },
];

export default function SectionsEditor({ cfg, set, categories, fold }) {
  const [adding, setAdding] = useState(false);
  const list = cfg.sections;
  const sources = [
    ...BASE_SOURCES,
    ...categories.map((category) => ({
      value: `category:${category.slug}`,
      label: `Category: ${category.name}`,
    })),
  ];
  const save = (next) => set(['sections'], next);
  const update = (index, patch) =>
    save(list.map((item, position) => (position === index ? { ...item, ...patch } : item)));
  const move = (index, data) => {
    const number = [...list];
    [number[index], number[index + data]] = [number[index + data], number[index]];
    save(number);
  };
  const add = (type) => {
    save([
      ...list,
      {
        id: `s${Date.now().toString(36)}`,
        type,
        enabled: true,
        title: type === 'rail' ? 'New row' : '',
        source: 'newest',
        ...(type === 'banners'
          ? {
              items: [
                { title: 'New promo', text: '', image_url: '', link: '/shop', cta: 'Shop now' },
              ],
            }
          : {}),
        ...(type === 'text' ? { body: '' } : {}),
      },
    ]);
    setAdding(false);
  };

  return (
    <Section
      {...fold}
      title="Home page layout"
      hint="Below the banner. Reorder, hide, or add rows of products."
    >
      {list.map((item, index) => (
        <div className={`sec-row${item.enabled ? '' : ' off'}`} key={item.id}>
          <div className="row between">
            <div className="row">
              <div className="fcard-order">
                <button
                  type="button"
                  className="icon-btn"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                  aria-label="Move up"
                >
                  <Icon name="up" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={index === list.length - 1}
                  onClick={() => move(index, 1)}
                  aria-label="Move down"
                >
                  <Icon name="down" />
                </button>
              </div>
              <strong>{TYPE_LABEL[item.type]}</strong>
            </div>
            <div className="row">
              <Switch
                label="Show"
                checked={item.enabled}
                onChange={(value) => update(index, { enabled: value })}
              />
              <button
                type="button"
                className="icon-btn"
                onClick={() => save(list.filter((_, position) => position !== index))}
                aria-label="Remove"
              >
                <Icon name="trash" />
              </button>
            </div>
          </div>
          {item.type === 'rail' && (
            <div className="row-2">
              <Field
                label="Row title"
                icon="text"
                value={item.title}
                maxLength={50}
                onChange={(event) => update(index, { title: event.target.value })}
              />
              <div className="field">
                <span className="field-label">
                  <Icon name="list" className="icon label-icon" />
                  Shows
                </span>
                <Select
                  label="Products to show"
                  value={item.source}
                  options={sources}
                  onChange={(value) => update(index, { source: value })}
                />
              </div>
            </div>
          )}
          {item.type === 'banners' && (
            <BannersEditor
              items={item.items || []}
              onChange={(value) => update(index, { items: value })}
            />
          )}
          {item.type === 'text' && (
            <>
              <Field
                label="Heading"
                icon="text"
                value={item.title}
                maxLength={50}
                onChange={(event) => update(index, { title: event.target.value })}
              />
              <label className="field">
                <span className="field-label">
                  <Icon name="chat" className="icon label-icon" />
                  Text
                </span>
                <textarea
                  rows="3"
                  maxLength={400}
                  value={item.body || ''}
                  onChange={(event) => update(index, { body: event.target.value })}
                />
                <Counter value={item.body} max={400} />
              </label>
            </>
          )}
        </div>
      ))}
      {adding ? (
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {Object.entries(TYPE_LABEL).map(([type, label]) => (
            <Button key={type} type="button" variant="soft" size="sm" onClick={() => add(type)}>
              {label}
            </Button>
          ))}
        </div>
      ) : (
        <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(true)}>
          <Icon name="plus" /> Add to home page
        </Button>
      )}
    </Section>
  );
}
