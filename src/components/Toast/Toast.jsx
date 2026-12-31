 /* components/Toast/Toast.jsx */
import { useEffect, useState, useCallback, createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../Icon/Icon';

const ToastContext = createContext(null);

const TOAST_ICONS = {
  success: 'circle',
  error: 'circle-xmark',
  warning: 'exclamation-triangle',
  info: 'circle-info'
};

let toastId = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = 'info', duration = 4000) => {
    const id = ++toastId;

    setToasts((prev) => [...prev, { id, message, type }]);

    if (duration > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((toast) => toast.id !== id));
      }, duration);
    }

    return id;
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={addToast}>
      {children}

      {createPortal(
        <div className="fixed right-4 top-4 z-[100] flex w-full max-w-sm flex-col gap-3">
          {toasts.map((toast) => (
            <div key={toast.id} role={toast.type === 'error' ? 'alert' : 'status'} aria-atomic="true" className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm font-medium leading-6 shadow-sm ${toast.type === 'success' ? 'border-success-border bg-success-soft text-secondary-800' : toast.type === 'error' ? 'border-danger-border bg-danger-soft text-danger-text' : toast.type === 'warning' ? 'border-warning-border bg-warning-soft text-text' : 'border-primary-200 bg-primary-50 text-primary-800'}`}>
              <Icon name={TOAST_ICONS[toast.type] || 'circle-info'} />
              <span className="min-w-0 flex-1">{toast.message}</span>
              <button type="button" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-current hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" onClick={() => removeToast(toast.id)} aria-label="Dismiss notification">
                <Icon name="close" size="sm" />
              </button>
            </div>
          ))}
        </div>,
        document.body
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);

  if (!ctx) throw new Error('useToast must be used within ToastProvider');

  return ctx;
}
