import type { TrackingSnapshot } from '@/contracts/tracking';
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
