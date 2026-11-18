import * as React from 'react';
import { CircleCheck, Info, XIcon } from 'lucide-react';
import { Toast as ToastPrimitive } from 'radix-ui';
import { useTranslation } from 'react-i18next';

import { cn } from '@/renderer/lib/utils';

const TONE_ICONS = { neutral: Info, success: CircleCheck };

function ToastProvider({ ...props }) {
    return <ToastPrimitive.Provider data-slot="toast-provider" {...props} />;
}

function ToastViewport({ className, ...props }) {
    return (
        <ToastPrimitive.Viewport
            data-slot="toast-viewport"
            className={cn(
                'fixed bottom-6 left-1/2 z-[100] flex w-[min(480px,calc(100vw-48px))] -translate-x-1/2 flex-col items-center gap-2 outline-none',
                className
            )}
            {...props}
        />
    );
}

function Toast({ className, tone = 'neutral', children, ...props }) {
    const Icon = TONE_ICONS[tone] ?? Info;

    return (
        <ToastPrimitive.Root
            data-slot="toast"
            data-tone={tone}
            type="background"
            className={cn(
                'group relative flex w-fit min-w-[280px] max-w-full items-center gap-3 overflow-hidden rounded-xl bg-brand-oxford py-3 pr-2 pl-4 text-sm font-semibold text-white shadow-xl data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:slide-out-to-right-6 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-3 motion-reduce:animate-none',
                className
            )}
            {...props}
        >
            <Icon className="size-4 shrink-0 text-brand-electric" aria-hidden="true" />
            {children}
        </ToastPrimitive.Root>
    );
}

function ToastTitle({ className, ...props }) {
    return (
        <ToastPrimitive.Title
            data-slot="toast-title"
            className={cn('min-w-0 flex-1 truncate', className)}
            {...props}
        />
    );
}

function ToastClose({ className, ...props }) {
    const { t } = useTranslation();

    return (
        <ToastPrimitive.Close
            data-slot="toast-close"
            aria-label={t('ui.dismiss')}
            className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-brand-electric focus-visible:outline-none',
                className
            )}
            {...props}
        >
            <XIcon className="size-4" aria-hidden="true" />
        </ToastPrimitive.Close>
    );
}

export { ToastProvider, ToastViewport, Toast, ToastTitle, ToastClose };
