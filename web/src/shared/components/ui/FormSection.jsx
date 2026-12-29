import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import Icon from './Icon.jsx';

// What is needed comes first and stays open. What only supports it ("more details") is a card folded to one line that says what is
// already set ("3 photos", "Not set"). One switch, "Show all details", opens every card and is remembered in this browser.
const KEY = 'ml_show_all';
const Ctx = createContext(null);

export function DetailsProvider({ children }) {
  const [all, setAll] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });
  const [revealed, setRevealed] = useState(false);
  const choose = useCallback((value) => {
    setAll(value);
    setRevealed(false);
    try {
      localStorage.setItem(KEY, value ? '1' : '0');
    } catch {
      /* not remembered in private mode */
    }
  }, []);
  // a problem found on save may sit in a folded card: open them all, without changing the remembered choice
  const reveal = useCallback(() => setRevealed(true), []);
  const value = useMemo(
    () => ({ all, open: all || revealed, choose, reveal }),
    [all, revealed, choose, reveal],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// Gives a whole page its own "show all details" state: export default withDetails(Page)
export const withDetails = (Page) =>
  function WithDetails(props) {
    return (
      <DetailsProvider>
        <Page {...props} />
      </DetailsProvider>
    );
  };

export const useDetails = () =>
  useContext(Ctx) || { all: false, open: false, choose() {}, reveal() {} };

// The line above the folded cards: what they are, and the switch that opens them all.
export function MoreDetails({
  title = 'More details',
  hint = 'Optional. Nothing here is needed to save.',
}) {
  const { all, choose } = useDetails();
  return (
    <div className="more-head">
      <div>
        <h2>{title}</h2>
        <p>{hint}</p>
      </div>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        aria-pressed={all}
        onClick={() => choose(!all)}
        data-testid="show-all-details"
      >
        {all ? 'Fold details' : 'Show all details'}
      </button>
    </div>
  );
}

// A titled block of a form. On desktop the explanation sits on the left and the fields on the right.
// optional: a card that is folded until opened, with `summary` (what is set) on its closed line.
export default function FormSection({
  title,
  description,
  aside,
  children,
  id,
  optional = false,
  summary = '',
  open: startOpen = false,
}) {
  const details = useDetails();
  const [mine, setMine] = useState(startOpen);
  if (!optional)
    return (
      <section className="asec" id={id}>
        <div className="asec-intro">
          <h2>{title}</h2>
          {description && <p>{description}</p>}
          {aside}
        </div>
        <div className="asec-body">{children}</div>
      </section>
    );
  const open = mine || details.open;
  const name = typeof title === 'string' ? title : '';
  return (
    <section className={`asec asec-more${open ? ' is-open' : ''}`} id={id} data-more={name}>
      <button
        type="button"
        className="asec-head"
        aria-expanded={open}
        onClick={() => setMine(!open)}
        data-testid="more-toggle"
      >
        <span className="asec-head-text">
          <b>{title}</b>
          {summary && <small>{summary}</small>}
        </span>
        <Icon name="chevron" />
      </button>
      {open && (
        <>
          <div className="asec-intro">
            {description && <p>{description}</p>}
            {aside}
          </div>
          <div className="asec-body">{children}</div>
        </>
      )}
    </section>
  );
}
