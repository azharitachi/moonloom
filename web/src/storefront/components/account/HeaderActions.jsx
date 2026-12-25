import { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';

// The account page's title bar is drawn once by the page; each section puts its own buttons (Add address, Save…) in its top right.
export const HeaderSlot = createContext(null);

export default function HeaderActions({ children }) {
  const slot = useContext(HeaderSlot);
  return slot ? createPortal(children, slot) : null;
}
