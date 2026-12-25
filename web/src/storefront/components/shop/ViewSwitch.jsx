import Icon from '../../../shared/components/ui/Icon.jsx';

// Two-way toggle between the store's visual design and a detailed list.
export default function ViewSwitch({ isList, onChoose }) {
  return (
    <div className="viewswitch" role="group" aria-label="View">
      <button
        type="button"
        aria-pressed={!isList}
        aria-label="Visual view"
        onClick={() => onChoose('grid')}
      >
        <Icon name="grid" />
      </button>
      <button
        type="button"
        aria-pressed={isList}
        aria-label="List view"
        onClick={() => onChoose('list')}
      >
        <Icon name="list" />
      </button>
    </div>
  );
}
