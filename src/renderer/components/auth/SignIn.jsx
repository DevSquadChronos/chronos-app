import { useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@/renderer/components/ui/button';
import { Spinner } from '@/renderer/components/ui/spinner';
import SignInBrandHeader from '@/renderer/components/auth/SignInBrandHeader';
import SignInFooter from '@/renderer/components/auth/SignInFooter';
import SignInSidebar from '@/renderer/components/auth/SignInSidebar';

const ERROR_COPY = {
    sign_in_cancelled: 'Sign-in was not completed. Please try again.',
    sign_in_failed: 'Sign-in failed, please try again.',
    network_error: "Can't reach the server. Check your connection and try again.",
    session_expired: 'Your session has expired. Please sign in again.',
    unknown_error: 'Something went wrong. Please try again.'
};

function errorMessage(code) {
    return ERROR_COPY[code] ?? ERROR_COPY.unknown_error;
}

export default function SignIn({ initialMessage = null, onSignedIn }) {
    const [waiting, setWaiting] = useState(false);
    const [message, setMessage] = useState(initialMessage);
    const attemptRef = useRef(0);

    async function handleSignIn() {
        attemptRef.current += 1;
        const attempt = attemptRef.current;

        setMessage(null);
        setWaiting(true);

        let result = null;
        try {
            result = await window.api?.auth.signIn();
        } catch {
            result = null;
        }

        if (attempt !== attemptRef.current) return;

        if (result?.ok) {
            onSignedIn?.(result.session);
            return;
        }

        setWaiting(false);
        setMessage(errorMessage(result?.error?.code));
    }

    function handleCancel() {
        attemptRef.current += 1;
        setWaiting(false);
        setMessage(null);
        void window.api?.auth.cancelSignIn();
    }

    return (
        <main className="relative isolate flex h-screen items-center justify-center overflow-y-auto overflow-x-hidden bg-gradient-to-b from-indigo-50 via-indigo-100 to-indigo-200 p-6 dark:from-slate-950 dark:via-indigo-950 dark:to-slate-950">
            <div
                aria-hidden
                className="pointer-events-none absolute inset-0 -z-10 opacity-30 [mask-image:linear-gradient(to_bottom,black,transparent_55%)]"
                style={{
                    backgroundImage:
                        'repeating-linear-gradient(to right, rgba(164,152,228,0.6), rgba(164,152,228,0.6) 2px, transparent 2px, transparent 128px), repeating-linear-gradient(to bottom, rgba(164,152,228,0.6), rgba(164,152,228,0.6) 2px, transparent 2px, transparent 128px)'
                }}
            />

            <div className="relative flex w-full max-w-5xl overflow-hidden rounded-3xl shadow-2xl">
                <SignInSidebar />

                <div className="flex w-full flex-col justify-center gap-5 bg-white px-8 pt-10 pb-8 sm:px-14 sm:py-20 dark:bg-slate-950">
                    <SignInBrandHeader />

                    <div className="flex flex-col gap-1.5">
                        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
                            Welcome back
                        </h2>
                        <p className="text-sm text-muted-foreground">
                            Sign in to your Chronos workspace.
                        </p>
                    </div>

                    <div className="flex flex-col gap-5">
                        {message && (
                            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                                {message}
                            </p>
                        )}

                        {waiting ? (
                            <div className="flex flex-col gap-3">
                                <p
                                    role="status"
                                    className="flex items-center justify-center gap-2 text-sm text-muted-foreground"
                                >
                                    <Spinner />
                                    Finish signing in in your browser
                                </p>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="lg"
                                    className="w-full"
                                    onClick={handleSignIn}
                                >
                                    <ExternalLink />
                                    Reopen browser
                                </Button>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    className="w-full"
                                    onClick={handleCancel}
                                >
                                    Cancel
                                </Button>
                            </div>
                        ) : (
                            <Button
                                type="button"
                                size="lg"
                                className="w-full"
                                onClick={handleSignIn}
                            >
                                <ExternalLink />
                                Sign in with Chronos
                            </Button>
                        )}

                        <SignInFooter />
                    </div>
                </div>
            </div>
        </main>
    );
}
