import Toast from '@/renderer/components/toast/Toast';
import { useToasts } from '@/renderer/contexts/ToastProvider';

export default function ToastStack() {
    const { toasts, dismiss } = useToasts();

    if (toasts.length === 0) {
        return null;
    }

    return (
        <div className="pointer-events-none fixed top-4 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2">
            {toasts.map((toast) => (
                <Toast
                    key={toast.id}
                    tone={toast.tone}
                    icon={toast.icon}
                    title={toast.title}
                    body={toast.body}
                    action={toast.action}
                    duration={toast.duration}
                    onDismiss={() => dismiss(toast.id)}
                />
            ))}
        </div>
    );
}
