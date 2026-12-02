import { FolderLock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PROTECTED_FOLDER } from '@/contracts/git-remotes';
import { Alert, AlertDescription, AlertTitle } from '@/renderer/components/ui/alert';
import { Button } from '@/renderer/components/ui/button';
import useGitRemotesStatus from '@/renderer/hooks/use-git-remotes-status';

const FOLDER_LABEL_KEY = {
    [PROTECTED_FOLDER.DOCUMENTS]: 'Documents',
    [PROTECTED_FOLDER.DESKTOP]: 'Desktop',
    [PROTECTED_FOLDER.DOWNLOADS]: 'Downloads'
};

function joinLabels(t, labels) {
    if (labels.length <= 1) {
        return labels.join('');
    }

    return t('{{list}} and {{last}}', {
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
            <AlertTitle>{t("Some folders aren't monitored")}</AlertTitle>
            <AlertDescription>
                <p>
                    {t(
                        "Chronos can't check git repositories in {{folders}}. Allow access in System Settings.",
                        { folders: joinLabels(t, labels) }
                    )}
                </p>
                <Button variant="outline" size="sm" onClick={openSettings}>
                    {t('Open System Settings')}
                </Button>
            </AlertDescription>
        </Alert>
    );
}
