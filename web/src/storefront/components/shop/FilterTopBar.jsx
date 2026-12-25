import { useEffect, useRef, useState } from 'react';
import { clearAll } from '../../lib/filterParams.js';
import Icon from '../../../shared/components/ui/Icon.jsx';
import FilterBody, { selectedOf } from './FilterBody.jsx';

// Desktop "filters on top" layout: one pill per filter, each opening a popover with its options.
export default function FilterTopBar({ facets, params, apply, count }) {
  const [openId, setOpenId] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    if (openId === null) return undefined;
    const close = (event) => {
      if (!ref.current?.contains(event.target)) setOpenId(null);
    };
    const esc = (event) => event.key === 'Escape' && setOpenId(null);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [openId]);

  return (
    <div className="ftop hide-mobile" ref={ref}>
      {facets.map((facet) => {
        const number = selectedOf(facet, params).length;
        const open = openId === facet.id;
        return (
          <div key={facet.id} className="ftop-item">
            <button
              type="button"
              className={`ftop-pill${number ? ' on' : ''}${open ? ' open' : ''}`}
              aria-expanded={open}
              onClick={() => setOpenId(open ? null : facet.id)}
            >
              {facet.label}
              {number > 0 && (
                <span className="fsec-count">{facet.type === 'price' ? '1' : number}</span>
              )}
              <Icon name="down" width={14} height={14} />
            </button>
            {open && (
              <div className="ftop-pop">
                <FilterBody facet={facet} params={params} apply={apply} />
              </div>
            )}
          </div>
        );
      })}
      {count > 0 && (
        <button type="button" className="link-btn" onClick={() => apply(clearAll(params))}>
          Clear all
        </button>
      )}
    </div>
  );
}
