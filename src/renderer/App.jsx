import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SignIn from '@/renderer/components/auth/SignIn';
import IdlePromptDialog from '@/renderer/components/idle/IdlePromptDialog';
import AppShell from '@/renderer/components/layout/AppShell';
import ScreenRecordingPermissionGate from '@/renderer/components/permissions/ScreenRecordingPermissionGate';
import Timer from '@/renderer/components/timer/Timer';
import ToastStack from '@/renderer/components/toast/ToastStack';
import { AuthProvider, useAuthState, useAuth } from '@/renderer/contexts/AuthProvider';
import { ColorSchemeProvider, useColorSchemeState } from '@/renderer/contexts/ColorSchemeProvider';
import {
    KeyboardShortcutsProvider,
    useKeyboardShortcutsState
} from '@/renderer/contexts/KeyboardShortcutsProvider';
import { LocaleProvider, useLocaleState } from '@/renderer/contexts/LocaleProvider';
import {
    OrganizationsProvider,
    useOrganizationsState
} from '@/renderer/contexts/OrganizationsProvider';
import {
    TimerWorkspaceProvider,
    useTimerWorkspaceState
} from '@/renderer/contexts/TimerWorkspaceProvider';
import { TimezoneProvider, useTimezoneState } from '@/renderer/contexts/TimezoneProvider';
import { ToastProvider, useToastsState } from '@/renderer/contexts/ToastProvider';
import useTrustedClock from '@/renderer/hooks/use-trusted-clock';
import { AUTH_STATUS } from '@/renderer/lib/status';

export default function App() {
    useTrustedClock();

    return (
        <LocaleProvider value={useLocaleState()}>
            <ColorSchemeProvider value={useColorSchemeState()}>
                <TimezoneLayer />
            </ColorSchemeProvider>
        </LocaleProvider>
    );
}

function TimezoneLayer() {
    return (
        <TimezoneProvider value={useTimezoneState()}>
            <AuthLayer />
        </TimezoneProvider>
    );
}

function AuthLayer() {
    return (
        <AuthProvider value={useAuthState()}>
            <AppContent />
        </AuthProvider>
    );
}

function AppContent() {
    const [platform, setPlatform] = useState(null);
    const { t } = useTranslation();
    const { status: authStatus, signInNotice, handleSignedIn } = useAuth();

    useEffect(() => {
        window.api?.getAppInfo().then((info) => setPlatform(info?.platform ?? null));
    }, []);

    if (authStatus === AUTH_STATUS.LOADING) {
        return (
            <main className="flex h-screen items-center justify-center bg-background text-foreground">
                <p className="text-sm text-muted-foreground">{t('Loading…')}</p>
            </main>
        );
    }

    if (authStatus === AUTH_STATUS.SIGNED_OUT) {
        return <SignIn initialMessage={signInNotice} onSignedIn={handleSignedIn} />;
    }

    return <SignedInWorkspace platform={platform} />;
}

function SignedInWorkspace({ platform }) {
    return (
        <OrganizationsProvider value={useOrganizationsState()}>
            <ToastLayer platform={platform} />
        </OrganizationsProvider>
    );
}

function ToastLayer({ platform }) {
    return (
        <ToastProvider value={useToastsState()}>
            <TimerWorkspaceLayer platform={platform} />
            <ToastStack />
        </ToastProvider>
    );
}

function TimerWorkspaceLayer({ platform }) {
    return (
        <TimerWorkspaceProvider value={useTimerWorkspaceState()}>
            <KeyboardShortcutsWorkspace platform={platform} />
        </TimerWorkspaceProvider>
    );
}

function KeyboardShortcutsWorkspace({ platform }) {
    return (
        <KeyboardShortcutsProvider value={useKeyboardShortcutsState()}>
            <ScreenRecordingPermissionGate />
            <IdlePromptDialog />
            <AppShell withTitleBarSpacer={platform === 'darwin'}>
                <Timer />
            </AppShell>
        </KeyboardShortcutsProvider>
    );
}
