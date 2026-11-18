import { FolderLock } from 'lucide-react';
import { PROTECTED_FOLDER } from '@/contracts/git-remotes';
import { Alert, AlertDescription, AlertTitle } from '@/renderer/components/ui/alert';
import { Button } from '@/renderer/components/ui/button';
import useGitRemotesStatus from '@/renderer/hooks/use-git-remotes-status';

const FOLDER_LABEL = {
    [PROTECTED_FOLDER.DOCUMENTS]: 'Documents',
    [PROTECTED_FOLDER.DESKTOP]: 'Desktop',
    [PROTECTED_FOLDER.DOWNLOADS]: 'Downloads'
};

function joinLabels(labels) {
    if (labels.length <= 1) {
        return labels.join('');
    }

    return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

export default function UnmonitoredFoldersNotice() {
    const { unmonitoredFolders } = useGitRemotesStatus();
    const labels = unmonitoredFolders.map((folder) => FOLDER_LABEL[folder]).filter(Boolean);

    if (labels.length === 0) {
        return null;
    }

    const openSettings = () => {
        window.api?.gitRemotes?.openPrivacySettings().catch((error) => {
            console.error('[git-remotes] could not open System Settings', error);
        });
    };

    return (
        <Alert>
            <FolderLock />
            <AlertTitle>Some folders aren&apos;t monitored</AlertTitle>
            <AlertDescription>
                <p>
                    Chronos can&apos;t check git repositories in {joinLabels(labels)}. Allow access
                    in System Settings.
                </p>
                <Button variant="outline" size="sm" onClick={openSettings}>
                    Open System Settings
                </Button>
            </AlertDescription>
        </Alert>
    );
}
