import type { WebContents } from 'electron';
import type { TrackingSnapshot } from '@/contracts/tracking';
import type { TrayMenuState } from '@/contracts/tray';
import type { WorkspaceTask } from '@/contracts/organizations';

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
    setFlyouts: (depth: number) => void;
    hidePopup: () => void;
    dismissPopup: () => void;
    signOut: () => Promise<void>;
    quit: () => void;
}
