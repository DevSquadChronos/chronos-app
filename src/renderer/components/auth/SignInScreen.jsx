import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/**
 * Renderer copy for each closed AuthError code (data-model.md `AuthError`).
 * `google_cancelled` intentionally renders nothing — a cancelled Google
 * consent flow silently returns to sign-in (contracts/ipc-auth.md).
 */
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

export default function SignInScreen({ initialMessage = null, onSignedIn }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [pending, setPending] = useState(null); // null | 'password' | 'google'
    const [message, setMessage] = useState(initialMessage);

    async function handlePasswordSubmit(event) {
        event.preventDefault();
        if (pending) return;

        setMessage(null);
        setPending('password');

        try {
            const result = await window.api?.auth.signInWithPassword(email, password);

            if (result?.ok) {
                onSignedIn?.(result.session);
                return;
            }

            setMessage(errorMessage(result?.error?.code) ?? errorMessage('unknown_error'));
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

            // google_cancelled renders no message by design.
            setMessage(errorMessage(result?.error?.code));
        } catch {
            setMessage(errorMessage('unknown_error'));
        } finally {
            setPending(null);
        }
    }

    return (
        <main className="flex h-screen flex-col items-center justify-center gap-6 bg-background px-6 text-foreground">
            <div className="w-full max-w-sm space-y-6">
                <div className="space-y-1 text-center">
                    <h1 className="text-2xl font-bold tracking-tight">Sign in</h1>
                    <p className="text-sm text-muted-foreground">DevSquad Time Tracker</p>
                </div>

                {message && (
                    <p
                        role="alert"
                        className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                    >
                        {message}
                    </p>
                )}

                <form className="space-y-4" onSubmit={handlePasswordSubmit}>
                    <div className="space-y-2">
                        <Label htmlFor="email">Email</Label>
                        <Input
                            id="email"
                            type="email"
                            autoComplete="email"
                            required
                            value={email}
                            disabled={pending !== null}
                            onChange={(event) => setEmail(event.target.value)}
                        />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="password">Password</Label>
                        <Input
                            id="password"
                            type="password"
                            autoComplete="current-password"
                            required
                            value={password}
                            disabled={pending !== null}
                            onChange={(event) => setPassword(event.target.value)}
                        />
                    </div>

                    <Button type="submit" className="w-full" disabled={pending !== null}>
                        {pending === 'password' ? 'Signing in…' : 'Sign in'}
                    </Button>
                </form>

                <div className="flex items-center gap-3">
                    <div className="h-px flex-1 bg-border" />
                    <span className="text-xs text-muted-foreground">or</span>
                    <div className="h-px flex-1 bg-border" />
                </div>

                <Button
                    type="button"
                    variant="outline"
                    className={cn('w-full')}
                    disabled={pending !== null}
                    onClick={handleGoogleSignIn}
                >
                    {pending === 'google' ? 'Waiting for Google…' : 'Sign in with Google'}
                </Button>
            </div>
        </main>
    );
}
