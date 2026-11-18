import { useTranslation } from 'react-i18next';
import {
    Toast,
    ToastClose,
    ToastProvider,
    ToastTitle,
    ToastViewport
} from '@/renderer/components/ui/toast';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';

const TOAST_DURATION_MS = 4500;

export default function WorkspaceToasts() {
    const { t } = useTranslation();
    const { toasts } = useTimerWorkspace();

    return (
        <ToastProvider duration={TOAST_DURATION_MS} label={t('timer.toasts.label')}>
            {toasts.items.map((toast) => (
                <Toast
                    key={toast.id}
                    tone={toast.tone}
                    onOpenChange={(open) => !open && toasts.dismiss(toast.id)}
                >
                    <ToastTitle>{toast.title}</ToastTitle>
                    <ToastClose />
                </Toast>
            ))}
            <ToastViewport />
        </ToastProvider>
    );
}
