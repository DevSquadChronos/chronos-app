import { useEffect, useState } from 'react';
import SignIn from '@/renderer/components/auth/SignIn';
import AppShell from '@/renderer/components/layout/AppShell';
import ScreenRecordingPermissionGate from '@/renderer/components/permissions/ScreenRecordingPermissionGate';
import IdlePromptDialog from '@/renderer/components/idle/IdlePromptDialog';
import Timer from '@/renderer/components/timer/Timer';
import AuthProvider from '@/renderer/contexts/AuthProvider';
import ColorSchemeProvider from '@/renderer/contexts/ColorSchemeProvider';
import TimerWorkspaceProvider from '@/renderer/contexts/TimerWorkspaceProvider';
import KeyboardShortcutsProvider from '@/renderer/contexts/KeyboardShortcutsProvider';
import useAuth from '@/renderer/hooks/use-auth';
import { AUTH_STATUS } from '@/renderer/lib/status';

export default function App() {
    return (
        <ColorSchemeProvider>
            <AuthProvider>
                <AppContent />
            </AuthProvider>
        </ColorSchemeProvider>
    );
}

function AppContent() {
    const [platform, setPlatform] = useState(null);
    const { status: authStatus, signInNotice, handleSignedIn } = useAuth();

    useEffect(() => {
        window.api?.getAppInfo().then((info) => setPlatform(info?.platform ?? null));
    }, []);

    if (authStatus === AUTH_STATUS.LOADING) {
        return (
            <main className="flex h-screen items-center justify-center bg-background text-foreground">
                <p className="text-sm text-muted-foreground">Loading…</p>
            </main>
        );
    }

    if (authStatus === AUTH_STATUS.SIGNED_OUT) {
        return <SignIn initialMessage={signInNotice} onSignedIn={handleSignedIn} />;
    }

    return (
        <TimerWorkspaceProvider>
            <KeyboardShortcutsProvider>
                <ScreenRecordingPermissionGate />
                <IdlePromptDialog />
                <AppShell withTitleBarSpacer={platform === 'darwin'}>
                    <Timer />
                </AppShell>
            </KeyboardShortcutsProvider>
        </TimerWorkspaceProvider>
    );
}
