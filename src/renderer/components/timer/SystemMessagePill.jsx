import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/renderer/components/ui/button';
import useSystemMessage from '@/renderer/hooks/use-system-message';
import { cn } from '@/renderer/lib/utils';

export default function SystemMessagePill() {
    const { t } = useTranslation();
    const { message, next, hide } = useSystemMessage();

    if (!message) {
        return null;
    }

    return (
        <div className="relative w-fit max-w-full">
            <button
                type="button"
                title={t('timer.systemMessage.showAnother')}
                onClick={next}
                className={cn(
                    'flex max-w-full cursor-pointer items-center gap-2 rounded-full border border-line-strong bg-card p-1 pr-10 text-left transition-colors outline-none',
                    'hover:bg-brand-subtle focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50'
                )}
            >
                <span
                    aria-hidden="true"
                    className="grid size-8 flex-none place-items-center rounded-full bg-brand-subtle text-base leading-none"
                >
                    {message.emoji}
                </span>
                <span
                    key={message.id}
                    className="text-sm font-semibold text-ink motion-safe:animate-system-message-in"
                >
                    {t(`systemMessages.${message.id}`)}
                </span>
            </button>
            <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t('timer.systemMessage.hideForToday')}
                onClick={hide}
                className="absolute top-1/2 right-2 -translate-y-1/2"
            >
                <X aria-hidden="true" />
            </Button>
        </div>
    );
}
