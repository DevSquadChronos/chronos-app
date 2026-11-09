import { createContext, useCallback, useContext, useRef, useState } from 'react';

const MAX_TOASTS = 3;

export function useToastsState() {
    const [toasts, setToasts] = useState([]);
    const nextIdRef = useRef(1);

    const push = useCallback((toast) => {
        const id = nextIdRef.current++;

        setToasts((current) => [{ ...toast, id }, ...current].slice(0, MAX_TOASTS));

        return id;
    }, []);

    const dismiss = useCallback(
        (id) => setToasts((current) => current.filter((toast) => toast.id !== id)),
        []
    );

    const clear = useCallback(
        (kind) => setToasts((current) => current.filter((toast) => toast.kind !== kind)),
        []
    );

    return { toasts, push, dismiss, clear };
}

export const ToastContext = createContext(null);

export const ToastProvider = ToastContext.Provider;

export const useToasts = () => useContext(ToastContext);
