import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Moon, Sun } from 'lucide-react';
import SignInScreen from '@/components/auth/SignInScreen';
import SignOutConfirmDialog from '@/components/auth/SignOutConfirmDialog';

const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please sign in again.';

export default function App() {
    const [dark, setDark] = useState(false);
    const [appInfo, setAppInfo] = useState(null);
    // 'loading' | 'signed-out' | 'signed-in'
    const [authStatus, setAuthStatus] = useState('loading');
    const [session, setSession] = useState(null);
    const [signInNotice, setSignInNotice] = useState(null);

    useEffect(() => {
        document.documentElement.classList.toggle('dark', dark);
    }, [dark]);

    useEffect(() => {
        window.api?.getAppInfo().then(setAppInfo);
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
            <main className="flex h-screen items-center justify-center bg-background text-foreground">
                <p className="text-sm text-muted-foreground">Loading…</p>
            </main>
        );
    }

    if (authStatus === 'signed-out') {
        return <SignInScreen initialMessage={signInNotice} onSignedIn={handleSignedIn} />;
    }

    return (
        <main className="flex h-screen flex-col items-center justify-center gap-6 bg-background text-foreground">
            <h1 className="text-4xl font-bold tracking-tight">DevSquad Time Tracker</h1>

            {session?.email && (
                <p className="text-sm text-muted-foreground">Signed in as {session.email}</p>
            )}

            {appInfo && (
                <p className="text-sm text-muted-foreground">
                    v{appInfo.version} — {appInfo.platform}
                </p>
            )}

            <div className="flex items-center gap-3">
                {dark ? (
                    <Button variant="outline" onClick={() => setDark(false)}>
                        <Sun className="mr-2 h-4 w-4" />
                        Light Mode
                    </Button>
                ) : (
                    <Button variant="outline" onClick={() => setDark(true)}>
                        <Moon className="mr-2 h-4 w-4" />
                        Dark Mode
                    </Button>
                )}

                <SignOutConfirmDialog onSignedOut={handleSignedOut} />
            </div>
        </main>
    );
}
