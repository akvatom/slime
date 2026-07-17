import React, { createContext, useCallback, useContext, useMemo, useState } from "react";

const ToastContext = createContext(null);

function normalizeToast(input, type = "info") {
    if (typeof input === "string") {
        return { message: input, type };
    }
    return {
        message: input?.message || "Уведомление",
        type: input?.type || type,
        ttl: input?.ttl,
    };
}

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);

    const dismissToast = useCallback((id) => {
        setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, []);

    const showToast = useCallback((input, type = "info") => {
        const toast = normalizeToast(input, type);
        const id = `toast_${Date.now()}_${Math.random().toString(16).slice(2)}`;
        const ttl = Number.isFinite(toast.ttl) ? toast.ttl : 4600;
        const now = Date.now();

        setToasts((prev) => {
            const duplicate = prev.some((item) => (
                item.message === toast.message
                && item.type === toast.type
                && now - Number(item.createdAt || 0) < 1200
            ));

            if (duplicate) {
                return prev;
            }

            return [
                ...prev.slice(-4),
                {
                    id,
                    message: toast.message,
                    type: toast.type,
                    createdAt: now,
                },
            ];
        });

        if (ttl > 0) {
            window.setTimeout(() => dismissToast(id), ttl);
        }

        return id;
    }, [dismissToast]);

    const value = useMemo(
        () => ({
            showToast,
            dismissToast,
        }),
        [showToast, dismissToast],
    );

    return (
        <ToastContext.Provider value={value}>
            {children}
            <ToastViewport toasts={toasts} onDismiss={dismissToast} />
        </ToastContext.Provider>
    );
}

export function useToast() {
    const context = useContext(ToastContext);

    if (!context) {
        return {
            showToast: () => null,
            dismissToast: () => null,
        };
    }

    return context;
}

export function ToastViewport({ toasts, onDismiss }) {
    if (!toasts?.length) {
        return null;
    }

    return (
        <div className="app-toast-viewport" aria-live="polite" aria-atomic="false">
            {toasts.map((toast) => (
                <button
                    key={toast.id}
                    type="button"
                    className={`app-toast app-toast-${toast.type || "info"}`}
                    onClick={() => onDismiss?.(toast.id)}
                >
                    <span>{toast.message}</span>
                    <small>×</small>
                </button>
            ))}
        </div>
    );
}

export function FloatingAlerts({ error, success, onDismissError, onDismissSuccess }) {
    const items = [];

    if (error) {
        items.push({ id: "error", type: "error", message: error, onDismiss: onDismissError });
    }
    if (success) {
        items.push({ id: "success", type: "success", message: success, onDismiss: onDismissSuccess });
    }

    if (!items.length) {
        return null;
    }

    return (
        <div className="app-toast-viewport app-toast-viewport-local" aria-live="polite">
            {items.map((item) => (
                <button
                    key={item.id}
                    type="button"
                    className={`app-toast app-toast-${item.type}`}
                    onClick={() => item.onDismiss?.()}
                >
                    <span>{item.message}</span>
                    <small>×</small>
                </button>
            ))}
        </div>
    );
}
