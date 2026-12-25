import { useEffect, useState } from 'react';
import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { clearAll } from '../../lib/filterParams.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import FilterPanel from './FilterPanel.jsx';

// Phone filter UI: edits a draft, shows live result counts, applies on "Show results".
export default function FilterSheet({ open, onClose, params, facets, onApply }) {
  const [draft, setDraft] = useState(params);
  useEffect(() => {
    if (open) setDraft(new URLSearchParams(params));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ask the API what the draft would return so facet counts and the button stay truthful.
  const { data } = useFetch(
    () =>
      open
        ? catalogApi.products({ ...Object.fromEntries(draft), page: undefined, limit: 1 })
        : Promise.resolve(null),
    [open, draft.toString()],
  );

  const apply = () => {
    onApply(draft);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filters"
      variant="bottom"
      footer={
        <>
          <Button variant="ghost" onClick={() => setDraft(clearAll(draft))}>
            Clear all
          </Button>
          <Button onClick={apply}>
            {data ? `Show ${data.total} result${data.total === 1 ? '' : 's'}` : 'Show results'}
          </Button>
        </>
      }
    >
      <div className="fpanel">
        <FilterPanel facets={data?.facets || facets} params={draft} apply={setDraft} />
      </div>
    </Sheet>
  );
}
