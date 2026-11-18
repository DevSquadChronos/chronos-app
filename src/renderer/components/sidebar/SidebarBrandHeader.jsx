import { PanelLeftIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import AppLogo from '@/renderer/components/ui/app-logo';
import { cn } from '@/renderer/lib/utils';

export default function SidebarBrandHeader({ collapsed, onExpand, toggleLabel, onToggle }) {
    const { t } = useTranslation();

    return (
        <div
            className={cn(
                'relative isolate flex h-16 shrink-0 items-center justify-between overflow-hidden py-4',
                collapsed ? 'px-2' : 'px-5'
            )}
        >
            {collapsed ? (
                <button
                    type="button"
                    aria-label={t('sidebar.toggle.expand')}
                    onClick={onExpand}
                    className="mx-auto"
                >
                    <AppLogo variant="white" size="sm" showText={false} />
                </button>
            ) : (
                <>
                    <AppLogo variant="white" size="sm" />

                    {onToggle && (
                        <button
                            type="button"
                            aria-label={toggleLabel}
                            onClick={onToggle}
                            className="flex size-8 shrink-0 items-center justify-center rounded-full text-sidenav-icon transition-colors outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-brand-electric"
                        >
                            <PanelLeftIcon strokeWidth={1.5} className="size-5" />
                        </button>
                    )}
                </>
            )}
        </div>
    );
}
