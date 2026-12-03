import { CircleAlert, ExternalLink } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SignInSidebar from '@/renderer/components/auth/SignInSidebar';
import SignInThemeToggle from '@/renderer/components/auth/SignInThemeToggle';
import { Spinner } from '@/renderer/components/ui/spinner';
import { cn } from '@/renderer/lib/utils';

const ERROR_KEY = {
    sign_in_cancelled: 'Sign-in was not completed. Please try again.',
    sign_in_failed: 'Sign-in failed, please try again.',
    network_error: "Can't reach the server. Check your connection and try again.",
    session_expired: 'Your session has expired. Please sign in again.',
    unknown_error: 'Something went wrong. Please try again.'
};

// Native buttons: the shadcn `Button` variants force `rounded-sm!` from `@layer components`,
// which no utility can override (earlier layers win for !important).
const PILL =
    'inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-transparent text-sm font-semibold transition-[background-color,box-shadow,filter,transform] duration-[120ms] outline-none focus-visible:ring-2 focus-visible:ring-tekhelet-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white active:translate-y-px dark:focus-visible:ring-electric dark:focus-visible:ring-offset-[#111A2E] [&_svg]:size-4';

const QUIET_HOVER = 'hover:bg-[#F3F0F7] dark:hover:bg-white/8';

const GRID_LINES =
    'linear-gradient(to right, var(--grid-line) 1px, transparent 1px), linear-gradient(to bottom, var(--grid-line) 1px, transparent 1px)';

function errorMessage(code, t) {
    return t(ERROR_KEY[code] ?? ERROR_KEY.unknown_error);
}

export default function SignIn({ initialMessage = null, onSignedIn }) {
    const { t } = useTranslation();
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

        if (attempt !== attemptRef.current) {
            return;
        }

        if (result?.ok) {
            onSignedIn?.(result.session);

            return;
        }

        setWaiting(false);
        setMessage(errorMessage(result?.error?.code, t));
    }

    function handleCancel() {
        attemptRef.current += 1;
        setWaiting(false);
        setMessage(null);
        void window.api?.auth.cancelSignIn();
    }

    return (
        <main className="relative isolate flex h-screen overflow-x-hidden overflow-y-auto bg-[linear-gradient(180deg,#F6F4F9_0%,#DCD0EE_100%)] px-4 pt-16 pb-8 font-display text-sm text-oxford antialiased min-[900px]:px-8 min-[900px]:py-10 dark:bg-[radial-gradient(70%_60%_at_100%_0%,rgba(95,32,135,0.35),transparent_70%),linear-gradient(180deg,#120B2C,#0B0F22)] dark:text-[#F2F0F7]">
            <div
                aria-hidden
                className="pointer-events-none absolute inset-0 -z-10 bg-size-[86px_86px] [--grid-line:rgba(95,32,135,0.07)] [mask-image:linear-gradient(180deg,#000_0%,transparent_30%)] dark:[--grid-line:rgba(212,196,234,0.06)]"
                style={{ backgroundImage: GRID_LINES }}
            />

            <SignInThemeToggle />

            <div className="m-auto grid w-[min(100%,1126px)] overflow-hidden rounded-[20px] border border-[#C9BEDB] bg-white shadow-[0_32px_64px_-32px_rgba(42,11,110,0.35)] min-[900px]:grid-cols-[minmax(0,460fr)_minmax(0,666fr)] dark:border-[rgba(212,196,234,0.14)] dark:bg-[rgba(17,26,46,0.72)] dark:shadow-[0_32px_64px_-24px_rgba(0,0,0,0.6)] dark:backdrop-blur-[18px]">
                <SignInSidebar />

                <section
                    aria-labelledby="sign-in-title"
                    className="grid place-items-center px-6 pt-9 pb-10 min-[900px]:px-12 min-[900px]:py-14"
                >
                    <div className="flex w-[min(100%,432px)] flex-col">
                        <span className="text-[11px] font-bold tracking-[0.14em] text-tekhelet uppercase dark:text-[#C9B3EE]">
                            {t('Sign in')}
                        </span>
                        <h1
                            id="sign-in-title"
                            className="mt-1.5 mb-1 text-[30px] leading-[1.15] font-extrabold tracking-[-0.025em]"
                        >
                            {t('Welcome back')}
                        </h1>
                        <p className="text-[#4A5168] dark:text-[#B8BCCB]">
                            {t('Sign in to your Chronos workspace.')}
                        </p>

                        <div className="mt-7 flex flex-col gap-4">
                            {message && (
                                <p
                                    role="alert"
                                    className="flex items-start gap-1.5 text-[13px] text-[#B42318] dark:text-[#FDA29B]"
                                >
                                    <CircleAlert className="mt-px size-4 shrink-0" />
                                    {message}
                                </p>
                            )}

                            {waiting ? (
                                <div className="flex flex-col gap-3">
                                    <p
                                        role="status"
                                        className="flex items-center justify-center gap-2 text-[#4A5168] dark:text-[#B8BCCB]"
                                    >
                                        <Spinner />
                                        {t('Finish signing in from your browser')}
                                    </p>
                                    <button
                                        type="button"
                                        className={cn(
                                            PILL,
                                            QUIET_HOVER,
                                            'border-[#8E86A3] dark:border-[#7D86A8]'
                                        )}
                                        onClick={handleSignIn}
                                    >
                                        <ExternalLink />
                                        {t('Reopen browser')}
                                    </button>
                                    <button
                                        type="button"
                                        className={cn(
                                            PILL,
                                            QUIET_HOVER,
                                            'text-[#4A5168] dark:text-[#B8BCCB]'
                                        )}
                                        onClick={handleCancel}
                                    >
                                        {t('Cancel')}
                                    </button>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    className={cn(
                                        PILL,
                                        'bg-linear-135/srgb from-tekhelet-2 via-tekhelet via-55% to-violet-deep text-white hover:brightness-110'
                                    )}
                                    onClick={handleSignIn}
                                >
                                    <ExternalLink />
                                    {t('Sign in with Chronos')}
                                </button>
                            )}
                        </div>
                    </div>
                </section>
            </div>
        </main>
    );
}
