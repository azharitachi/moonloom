import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

// const toast = useToast(); toast('Saved', { to: '/shopper', label: 'View' })
export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const timer = useRef();

  const show = useCallback((message, action) => {
    clearTimeout(timer.current);
    setToast({ message, action, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <div className="toast" role="status" key={toast.id}>
          <span>{toast.message}</span>
          {toast.action && <Link to={toast.action.to}>{toast.action.label}</Link>}
        </div>
      )}
    </ToastContext.Provider>
  );
}
