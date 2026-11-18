import { FolderLock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PROTECTED_FOLDER } from '@/contracts/git-remotes';
import { Alert, AlertDescription, AlertTitle } from '@/renderer/components/ui/alert';
import { Button } from '@/renderer/components/ui/button';
import useGitRemotesStatus from '@/renderer/hooks/use-git-remotes-status';

const FOLDER_LABEL_KEY = {
    [PROTECTED_FOLDER.DOCUMENTS]: 'timer.unmonitoredFolders.documents',
    [PROTECTED_FOLDER.DESKTOP]: 'timer.unmonitoredFolders.desktop',
    [PROTECTED_FOLDER.DOWNLOADS]: 'timer.unmonitoredFolders.downloads'
};

function joinLabels(t, labels) {
    if (labels.length <= 1) {
        return labels.join('');
    }

    return t('timer.unmonitoredFolders.labelJoin', {
        list: labels.slice(0, -1).join(', '),
        last: labels[labels.length - 1]
    });
}

export default function UnmonitoredFoldersNotice() {
    const { t } = useTranslation();
    const { unmonitoredFolders } = useGitRemotesStatus();
    const labels = unmonitoredFolders
        .map((folder) => (FOLDER_LABEL_KEY[folder] ? t(FOLDER_LABEL_KEY[folder]) : null))
        .filter(Boolean);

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
            <AlertTitle>{t('timer.unmonitoredFolders.title')}</AlertTitle>
            <AlertDescription>
                <p>{t('timer.unmonitoredFolders.body', { folders: joinLabels(t, labels) })}</p>
                <Button variant="outline" size="sm" onClick={openSettings}>
                    {t('timer.unmonitoredFolders.openSettings')}
                </Button>
            </AlertDescription>
        </Alert>
    );
}
