import Button from '../../../shared/components/ui/Button.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Section from './Section.jsx';

const ICONS = [
  ['check', 'Tick'],
  ['truck', 'Delivery'],
  ['cash', 'Cash'],
  ['box', 'Box'],
  ['tag', 'Tag'],
  ['phone', 'Phone'],
  ['bank', 'Bank'],
  ['users', 'People'],
];

export default function PerksSection({ cfg, set, fold }) {
  const list = cfg.perks;
  const save = (number) => set(['perks'], number);
  const update = (index, patch) =>
    save(list.map((item, position) => (position === index ? { ...item, ...patch } : item)));
  return (
    <Section
      {...fold}
      title="Benefits strip"
      hint="Short promises such as warranty or delivery. Use {freeShipping} to insert your free-delivery amount."
    >
      {list.map((item, index) => (
        <div className="sec-row" key={index}>
          <div className="row">
            <div style={{ width: 130, flex: 'none' }}>
              <Select
                label="Icon"
                value={item.icon}
                options={ICONS.map(([value, label]) => ({ value, label }))}
                onChange={(value) => update(index, { icon: value })}
              />
            </div>
            <input
              value={item.title}
              maxLength={40}
              placeholder="Title"
              aria-label="Title"
              onChange={(event) => update(index, { title: event.target.value })}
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
          <input
            value={item.text}
            maxLength={60}
            placeholder="Small text"
            aria-label="Small text"
            onChange={(event) => update(index, { text: event.target.value })}
          />
        </div>
      ))}
      {list.length < 4 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => save([...list, { icon: 'check', title: 'New benefit', text: '' }])}
        >
          <Icon name="plus" /> Add benefit
        </Button>
      )}
    </Section>
  );
}
