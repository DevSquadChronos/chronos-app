import { AuthProvider, useAuthState } from '@/renderer/contexts/AuthProvider';
import { ColorSchemeProvider, useColorSchemeState } from '@/renderer/contexts/ColorSchemeProvider';
import {
    OrganizationsProvider,
    useOrganizationsState
} from '@/renderer/contexts/OrganizationsProvider';
import {
    TimerWorkspaceProvider,
    useTimerWorkspaceState
} from '@/renderer/contexts/TimerWorkspaceProvider';
import {
    KeyboardShortcutsProvider,
    useKeyboardShortcutsState
} from '@/renderer/contexts/KeyboardShortcutsProvider';

export function WithAuth({ children }) {
    return <AuthProvider value={useAuthState()}>{children}</AuthProvider>;
}

export function WithColorScheme({ children }) {
    return <ColorSchemeProvider value={useColorSchemeState()}>{children}</ColorSchemeProvider>;
}

export function WithOrganizations({ children }) {
    return (
        <OrganizationsProvider value={useOrganizationsState()}>{children}</OrganizationsProvider>
    );
}

function TimerWorkspaceLayer({ children }) {
    return (
        <TimerWorkspaceProvider value={useTimerWorkspaceState()}>{children}</TimerWorkspaceProvider>
    );
}

export function WithTimerWorkspace({ children }) {
    return (
        <WithOrganizations>
            <TimerWorkspaceLayer>{children}</TimerWorkspaceLayer>
        </WithOrganizations>
    );
}

export function WithKeyboardShortcuts({ children }) {
    return (
        <KeyboardShortcutsProvider value={useKeyboardShortcutsState()}>
            {children}
        </KeyboardShortcutsProvider>
    );
}
