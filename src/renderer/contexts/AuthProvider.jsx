import { createContext, useCallback, useEffect, useState } from 'react';
import { AUTH_STATUS } from '@/renderer/lib/status';

const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please sign in again.';

export const AuthContext = createContext(null);

export default function AuthProvider({ children }) {
    const [status, setStatus] = useState(AUTH_STATUS.LOADING);
    const [session, setSession] = useState(null);
    const [signInNotice, setSignInNotice] = useState(null);

    const handleSignedIn = useCallback((newSession) => {
        setSession(newSession);
        setSignInNotice(null);
        setStatus(AUTH_STATUS.SIGNED_IN);
    }, []);

    const signOut = useCallback(() => {
        setSession(null);
        setSignInNotice(null);
        setStatus(AUTH_STATUS.SIGNED_OUT);
    }, []);

    useEffect(() => {
        let cancelled = false;

        window.api?.auth.getSession().then((result) => {
            if (cancelled) return;

            if (result?.signedIn) {
                setSession(result);
                setStatus(AUTH_STATUS.SIGNED_IN);
            } else {
                setSignInNotice(
                    result?.reason === 'session_expired' ? SESSION_EXPIRED_MESSAGE : null
                );
                setStatus(AUTH_STATUS.SIGNED_OUT);
            }
        });

        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        const unsubscribe = window.api?.auth.onSessionInvalidated(() => {
            setSession(null);
            setSignInNotice(SESSION_EXPIRED_MESSAGE);
            setStatus(AUTH_STATUS.SIGNED_OUT);
        });

        return () => unsubscribe?.();
    }, []);

    return (
        <AuthContext.Provider
            value={{
                status,
                signInNotice,
                name: session?.name ?? '',
                email: session?.email ?? '',
                avatar: session?.avatar,
                signOut,
                handleSignedIn
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}
