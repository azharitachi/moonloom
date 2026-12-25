import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { listOf, setSingle } from '../../lib/filterParams.js';
import Chip from '../../../shared/components/ui/Chip.jsx';

// Fast one-tap category switch above the grid (independent of the admin's filter list).
export default function CategoryChips({ params, apply }) {
  const { data } = useFetch(() => catalogApi.categories(), []);
  const active = listOf(params, 'category');
  return (
    <div className="scroll-row cat-chips">
      <Chip active={!active.length} onClick={() => apply(setSingle(params, 'category', ''))}>
        All
      </Chip>
      {(data?.items || []).map((item) => (
        <Chip
          key={item.id}
          active={active.length === 1 && active[0] === item.slug}
          onClick={() => apply(setSingle(params, 'category', item.slug))}
        >
          {item.name}
        </Chip>
      ))}
    </div>
  );
}
