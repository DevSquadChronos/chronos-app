export const PROTECTED_FOLDER = {
    DOCUMENTS: 'documents',
    DESKTOP: 'desktop',
    DOWNLOADS: 'downloads'
} as const;

export type ProtectedFolder = (typeof PROTECTED_FOLDER)[keyof typeof PROTECTED_FOLDER];

export interface GitRemotesStatus {
    unmonitoredFolders: ProtectedFolder[];
}
