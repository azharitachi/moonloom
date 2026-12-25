import React from 'react';
import Select from './Select.jsx';

// The phone version of a row of tabs: one dropdown that shows the tab you are on. The tab row itself is hidden by CSS on a phone
// (give it the class "has-m"), so nothing has to scroll sideways.
// items: [{ key, label, count? }]
export default function MobileTabs({ items, active, onPick, label = 'Section' }) {
  return (
    <div className="tabs-m" data-testid="tabs-mobile">
      <Select
        block
        value={active}
        label={label}
        options={items.map((item) => ({
          value: item.key,
          label: item.count ? `${item.label} (${item.count})` : item.label,
        }))}
        onChange={onPick}
      />
    </div>
  );
}
