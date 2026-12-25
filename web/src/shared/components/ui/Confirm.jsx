import { createContext, useCallback, useContext, useRef, useState } from 'react';
import Button from './Button.jsx';
import Sheet from './Sheet.jsx';

const Ctx = createContext(() => Promise.resolve(true));

// const confirm = useConfirm(); if (!(await confirm({ title, text, confirmLabel, danger }))) return;
export const useConfirm = () => useContext(Ctx);

export function ConfirmProvider({ children }) {
  const [ask, setAsk] = useState(null);
  const resolver = useRef(null);
  const confirm = useCallback(
    (opts) =>
      new Promise((resolve) => {
        resolver.current = resolve;
        setAsk(opts);
      }),
    [],
  );
  const done = (value) => {
    resolver.current?.(value);
    resolver.current = null;
    setAsk(null);
  };
  return (
    <Ctx.Provider value={confirm}>
      {children}
      <Sheet
        open={!!ask}
        onClose={() => done(false)}
        title={ask?.title || 'Are you sure?'}
        footer={
          <>
            <Button
              variant="ghost"
              data-autofocus={ask?.danger ? '' : undefined}
              onClick={() => done(false)}
            >
              {ask?.cancelLabel || 'Cancel'}
            </Button>
            <Button
              variant={ask?.danger ? 'danger-solid' : 'primary'}
              data-autofocus={ask?.danger ? undefined : ''}
              onClick={() => done(true)}
            >
              {ask?.confirmLabel || 'Confirm'}
            </Button>
          </>
        }
      >
        {ask?.text && <p className="confirm-text">{ask.text}</p>}
      </Sheet>
    </Ctx.Provider>
  );
}
