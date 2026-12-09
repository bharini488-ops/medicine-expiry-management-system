import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from "lucide-react";

const ToastContext = createContext(null);

const VARIANT_STYLES = {
  success: {
    container: "border-emerald-200 bg-white text-slate-900",
    icon: CheckCircle2,
    iconClass: "text-emerald-600",
  },
  error: {
    container: "border-red-200 bg-white text-slate-900",
    icon: AlertCircle,
    iconClass: "text-red-600",
  },
  warning: {
    container: "border-amber-200 bg-white text-slate-900",
    icon: AlertTriangle,
    iconClass: "text-amber-600",
  },
  info: {
    container: "border-teal-200 bg-white text-slate-900",
    icon: Info,
    iconClass: "text-teal-600",
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message, type = "info", title = "") => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, message, type, title }]);
      setTimeout(() => {
        removeToast(id);
      }, 4200);
    },
    [removeToast]
  );

  const toast = useMemo(
    () => ({
      success: (msg, title = "Success") => showToast(msg, "success", title),
      error: (msg, title = "Action Failed") => showToast(msg, "error", title),
      warning: (msg, title = "Attention") => showToast(msg, "warning", title),
      info: (msg, title = "Update") => showToast(msg, "info", title),
    }),
    [showToast]
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        className="fixed top-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0 pointer-events-none"
        aria-live="polite"
      >
        {toasts.map((item) => {
          const style = VARIANT_STYLES[item.type] || VARIANT_STYLES.info;
          const Icon = style.icon;
          return (
            <div
              key={item.id}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-elevated transition-all duration-200 ${style.container}`}
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconClass}`} />
              <div className="min-w-0 flex-1">
                {item.title && <p className="text-sm font-semibold text-slate-900">{item.title}</p>}
                <p className="text-sm text-slate-600 break-words">{item.message}</p>
              </div>
              <button
                type="button"
                onClick={() => removeToast(item.id)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}
