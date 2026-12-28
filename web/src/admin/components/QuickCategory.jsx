import { useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import { useAccess } from '../hooks/useAccess.jsx';
import { useLimit } from '../hooks/useLimit.js';
import Icon from '../../shared/components/ui/Icon.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import CategoryForm from './CategoryForm.jsx';

// "New category" next to the category choice on the product page: the category is made in a side panel, so the product the admin
// is typing is untouched, and it is chosen for this product straight away.
export default function QuickCategory({ count, onCreated }) {
  const { can } = useAccess();
  const toast = useToast();
  const lim = useLimit('categories', count);
  const [open, setOpen] = useState(false);
  if (!can('categories.edit')) return null;

  const save = async (body) => {
    const { category } = await adminApi.categories.create(body);
    toast('Category added');
    setOpen(false);
    onCreated(category);
  };
  return (
    <>
      <button
        type="button"
        className="link-btn quick-add"
        data-testid="new-category"
        disabled={lim.full}
        title={lim.full ? 'Your plan’s category limit is reached' : undefined}
        onClick={() => setOpen(true)}
      >
        <Icon name="plus" /> New category
      </button>
      {lim.full && <span className="field-hint">Your plan’s category limit is reached.</span>}
      <Sheet open={open} onClose={() => setOpen(false)} title="New category" variant="drawer">
        {/* the panel sits inside the product form in the React tree: its submit must not save the product */}
        <div onSubmit={(event) => event.stopPropagation()}>
          <CategoryForm
            key={open ? 'open' : 'closed'}
            onSave={save}
            onCancel={() => setOpen(false)}
          />
        </div>
      </Sheet>
    </>
  );
}
