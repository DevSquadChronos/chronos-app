import { useCallback, useEffect, useState } from 'react';
import SignInScreen from '@/components/auth/SignInScreen';
import AppShell from '@/components/layout/AppShell';
import IconRail from '@/components/layout/IconRail';
import ScreenRecordingPermissionGate from '@/components/ScreenRecordingPermissionGate';
import TimerScreen from '@/screens/TimerScreen';

const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please sign in again.';

export default function App() {
    const [dark, setDark] = useState(false);
    const [platform, setPlatform] = useState(null);
    const [authStatus, setAuthStatus] = useState('loading');
    const [session, setSession] = useState(null);
    const [signInNotice, setSignInNotice] = useState(null);

    useEffect(() => {
        document.documentElement.classList.toggle('dark', dark);
    }, [dark]);

    useEffect(() => {
        window.api?.getAppInfo().then((info) => setPlatform(info?.platform ?? null));
    }, []);

    useEffect(() => {
        let cancelled = false;

        window.api?.auth.getSession().then((result) => {
            if (cancelled) return;

            if (result?.signedIn) {
                setSession(result);
                setAuthStatus('signed-in');
            } else {
                setSignInNotice(
                    result?.reason === 'session_expired' ? SESSION_EXPIRED_MESSAGE : null
                );
                setAuthStatus('signed-out');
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
            setAuthStatus('signed-out');
        });

        return () => unsubscribe?.();
    }, []);

    const handleSignedIn = useCallback((newSession) => {
        setSession(newSession);
        setSignInNotice(null);
        setAuthStatus('signed-in');
    }, []);

    const handleSignedOut = useCallback(() => {
        setSession(null);
        setSignInNotice(null);
        setAuthStatus('signed-out');
    }, []);

    if (authStatus === 'loading') {
        return (
            <>
                <ScreenRecordingPermissionGate />
                <main className="flex h-screen items-center justify-center bg-background text-foreground">
                    <p className="text-sm text-muted-foreground">Loading…</p>
                </main>
            </>
        );
    }

    if (authStatus === 'signed-out') {
        return (
            <>
                <ScreenRecordingPermissionGate />
                <SignInScreen initialMessage={signInNotice} onSignedIn={handleSignedIn} />
            </>
        );
    }

    return (
        <>
            <ScreenRecordingPermissionGate />
            <AppShell
                withTitleBarSpacer={platform === 'darwin'}
                rail={
                    <IconRail
                        email={session?.email}
                        name={session?.name}
                        avatar={session?.avatar}
                        dark={dark}
                        onToggleDark={() => setDark((value) => !value)}
                        onSignedOut={handleSignedOut}
                    />
                }
            >
                <TimerScreen email={session?.email} />
            </AppShell>
        </>
    );
}
