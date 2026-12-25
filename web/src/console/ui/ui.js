// The Console's small UI layer that any code can call, in or out of a screen: toasts, dialogs, side panels and menus.
// `dialog(render)` and `panel(render)` return a promise that settles when the box closes: `close(value)` resolves it with
// `value`, and closing without a value (the ✕ button, Esc) gives `undefined`. This lets a flow read like a script:
//   if (!(await confirmBox('Delete?', 'This cannot be undone.', 'Delete', true))) return;
// `render(close)` returns React elements; use a component inside it when the box needs state.
let uid = 0;
let state = { toasts: [], dlg: null, side: null, menu: null };
const listeners = new Set();
const set = (next) => {
  state = { ...state, ...next };
  for (const fn of listeners) fn();
};
export const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const snapshot = () => state;

export function toast(message, kind = '') {
  uid += 1;
  const item = { id: uid, message, kind };
  set({ toasts: [...state.toasts, item] });
  setTimeout(
    () => set({ toasts: state.toasts.filter((one) => one.id !== item.id) }),
    kind === 'bad' ? 6000 : 3200,
  );
}

export function dialog(render, side = false, wide = false) {
  return new Promise((resolve) => {
    const slot = side ? 'side' : 'dlg';
    state[slot]?.resolve(undefined); // a box that is replaced counts as closed without a value
    uid += 1;
    const item = { id: uid, render, resolve, wide };
    item.close = (value) => {
      if (state[slot] !== item) return;
      set({ [slot]: null });
      resolve(value);
    };
    set({ [slot]: item });
  });
}
// a panel that slides in from the right: for forms and documents that need room
export const panel = (render, wide = false) => dialog(render, true, wide);
export const isSideOpen = () => !!state.side;
export const closeBox = (side) => {
  const item = state[side ? 'side' : 'dlg'];
  if (item) item.close(undefined);
};

export function closeMenu() {
  if (state.menu) set({ menu: null });
}
// A small list of actions under a button. `items` are `{label, run}`, or '-' for a divider.
export function menu(anchor, items) {
  const box = anchor.getBoundingClientRect();
  set({
    menu: {
      items,
      top: box.bottom + window.scrollY + 6,
      left: Math.max(8, Math.min(window.innerWidth - 230, box.right + window.scrollX - 210)),
    },
  });
  setTimeout(() => document.addEventListener('click', closeMenu, { once: true }));
}
