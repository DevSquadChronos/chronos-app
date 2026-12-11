import type { WebContents } from 'electron';
import type { WorkspaceTask } from '@/contracts/organizations';
import type { TrackingSnapshot } from '@/contracts/tracking';
import type { TrayMenuState } from '@/contracts/tray';

export type SwitchTaskHandler = (task: WorkspaceTask, snapshot: TrackingSnapshot) => void;

export interface TrayMenuHandlers {
    onPauseResume: (snapshot: TrackingSnapshot) => void;
    onSwitchTask: SwitchTaskHandler;
    onOpenWindow: () => void;
    onSignOut: () => void;
    onQuit: () => void;
}

export interface ProjectGroup {
    id: number;
    name: string;
    tasks: WorkspaceTask[];
}

export interface TrayIpcDeps {
    getPopupWebContents: () => WebContents | null;
    buildState: () => Promise<TrayMenuState>;
    setHeight: (height: number) => void;
    hidePopup: () => void;
    dismissPopup: () => void;
    openWindow: () => void;
    signOut: () => Promise<void>;
    quit: () => void;
}
