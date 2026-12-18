import { createContext, useCallback, useContext, useState } from 'react';
import Icon from '../components/Icon';

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const toast = useCallback((message, tone = 'ok', ms = 4200) => {
    const id = Math.random().toString(36).slice(2);
    setToasts(list => [...list.slice(-3), { id, message, tone }]);
    setTimeout(() => setToasts(list => list.filter(item => item.id !== id)), ms);
  }, []);
  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end sm:px-6" aria-live="polite">
        {toasts.map(item => (
          <div key={item.id} className="animate-rise pointer-events-auto flex max-w-md items-start gap-3 rounded-xl border border-white/10 bg-night px-4 py-3 text-[0.88rem] text-white shadow-2xl">
            <Icon name={item.tone === 'error' ? 'alert' : 'checkCircle'} size={17} className={`mt-0.5 ${item.tone === 'error' ? 'text-red-400' : 'text-teal'}`} />
            <span className="leading-snug">{item.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
