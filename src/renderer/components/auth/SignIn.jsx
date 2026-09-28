import { useState } from 'react';
import { Button } from '@/renderer/components/ui/button';
import { Input } from '@/renderer/components/ui/input';
import { Label } from '@/renderer/components/ui/label';
import { Spinner } from '@/renderer/components/ui/spinner';
import GoogleIcon from '@/renderer/icons/google.tsx';
import PasswordInput from '@/renderer/components/ui/input/password';
import SignInBrandHeader from '@/renderer/components/auth/SignInBrandHeader';
import SignInFooter from '@/renderer/components/auth/SignInFooter';
import SignInSidebar from '@/renderer/components/auth/SignInSidebar';

const ERROR_COPY = {
    invalid_credentials: 'Incorrect email or password.',
    email_not_verified: 'Please verify your email before signing in.',
    google_no_account: 'No account found for that Google email.',
    network_error: "Can't reach the server. Check your connection and try again.",
    session_expired: 'Your session has expired. Please sign in again.',
    unknown_error: 'Something went wrong. Please try again.'
};

function errorMessage(code) {
    return ERROR_COPY[code] ?? null;
}

export default function SignIn({ initialMessage = null, onSignedIn }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [pending, setPending] = useState(null);
    const [message, setMessage] = useState(initialMessage);
    const [fieldError, setFieldError] = useState(false);

    async function handlePasswordSubmit(event) {
        event.preventDefault();
        if (pending) return;

        setMessage(null);
        setFieldError(false);
        setPending('password');

        try {
            const result = await window.api?.auth.signInWithPassword(email, password);

            if (result?.ok) {
                onSignedIn?.(result.session);
                return;
            }

            const code = result?.error?.code;
            setMessage(errorMessage(code) ?? errorMessage('unknown_error'));
            setFieldError(code === 'invalid_credentials');
        } catch {
            setMessage(errorMessage('unknown_error'));
        } finally {
            setPending(null);
        }
    }

    async function handleGoogleSignIn() {
        if (pending) return;

        setMessage(null);
        setPending('google');

        try {
            const result = await window.api?.auth.signInWithGoogle();

            if (result?.ok) {
                onSignedIn?.(result.session);
                return;
            }

            setMessage(errorMessage(result?.error?.code));
        } catch {
            setMessage(errorMessage('unknown_error'));
        } finally {
            setPending(null);
        }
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

                    <form className="flex flex-col gap-5" onSubmit={handlePasswordSubmit}>
                        {message && (
                            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                                {message}
                            </p>
                        )}

                        <div className="grid gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="email">Email</Label>
                                <Input
                                    id="email"
                                    type="email"
                                    placeholder="you@company.com"
                                    autoComplete="email"
                                    required
                                    value={email}
                                    disabled={pending !== null}
                                    aria-invalid={fieldError}
                                    onChange={(event) => setEmail(event.target.value)}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="password">Password</Label>
                                <PasswordInput
                                    id="password"
                                    name="password"
                                    placeholder="••••••••"
                                    autoFocus
                                    autoComplete="current-password"
                                    required
                                    value={password}
                                    disabled={pending !== null}
                                    aria-invalid={fieldError}
                                    onChange={(event) => setPassword(event.target.value)}
                                />
                            </div>
                        </div>

                        <Button
                            type="submit"
                            size="lg"
                            className="w-full"
                            disabled={pending !== null}
                            aria-busy={pending === 'password'}
                        >
                            {pending === 'password' && <Spinner />}
                            Sign in
                        </Button>

                        <div className="flex items-center gap-2">
                            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                            <span className="text-xs tracking-[0.3px] text-slate-400">or</span>
                            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                        </div>

                        <Button
                            type="button"
                            variant="outline"
                            className="h-12 w-full border-slate-300 bg-white text-[#1e2230] shadow-[0px_1px_2px_0px_rgba(15,23,42,0.05)] hover:bg-slate-50 hover:text-[#1e2230] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                            disabled={pending !== null}
                            aria-busy={pending === 'google'}
                            onClick={handleGoogleSignIn}
                        >
                            {pending === 'google' ? <Spinner /> : <GoogleIcon className="size-5" />}
                            Continue with Google
                        </Button>

                        <SignInFooter />
                    </form>
                </div>
            </div>
        </main>
    );
}
