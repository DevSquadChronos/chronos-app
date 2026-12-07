import { AuthProvider, useAuthState } from '@/renderer/contexts/AuthProvider';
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

export function WithAuth({ children }) {
    return <AuthProvider value={useAuthState()}>{children}</AuthProvider>;
}

export function WithColorScheme({ children }) {
    return <ColorSchemeProvider value={useColorSchemeState()}>{children}</ColorSchemeProvider>;
}

export function WithLocale({ children }) {
    return <LocaleProvider value={useLocaleState()}>{children}</LocaleProvider>;
}

export function WithTimezone({ children }) {
    return <TimezoneProvider value={useTimezoneState()}>{children}</TimezoneProvider>;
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

export function WithToasts({ children }) {
    return <ToastProvider value={useToastsState()}>{children}</ToastProvider>;
}

export function WithTimerWorkspace({ children }) {
    return (
        <WithOrganizations>
            <WithToasts>
                <TimerWorkspaceLayer>{children}</TimerWorkspaceLayer>
            </WithToasts>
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
