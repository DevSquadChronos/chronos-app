export const GIT_REMOTE_ACTION = {
    ADDED: 'added',
    CHANGED: 'changed',
    REMOVED: 'removed'
} as const;

export type GitRemoteAction = (typeof GIT_REMOTE_ACTION)[keyof typeof GIT_REMOTE_ACTION];

declare const stripped: unique symbol;

export type StrippedUrl = string & { readonly [stripped]: true };

export type ParsedRemotes = Map<string, StrippedUrl>;

export interface KnownRepository {
    repositoryPath: string;
    remotes: ParsedRemotes;
}

export interface NewGitRemoteEvent {
    action: GitRemoteAction;
    repositoryPath: string;
    remoteName: string;
    url: StrippedUrl;
    previousUrl: StrippedUrl | null;
}

export interface QueuedGitRemoteEvent {
    id: string;
    userId: string;
    organizationSlug: string;
    action: GitRemoteAction;
    repositoryPath: string;
    remoteName: string;
    url: string;
    previousUrl: string | null;
    occurredAt: string;
    uploadAttempts: number;
}

export interface GitCaptureContext {
    userId: string;
    organizationSlug: string;
    occurredAt: string;
}

export type GitSidecarLine =
    | { type: 'ready' }
    | { type: 'config'; path: string; scan: boolean }
    | { type: 'scan-done'; root: string }
    | { type: 'reset'; reason: 'dropped' | 'root-changed' };
