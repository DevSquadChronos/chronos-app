import { PanelLeftIcon } from 'lucide-react';
import AppLogo from '@/components/app-logo';
import { cn } from '@/lib/utils';

export default function SidebarBrandHeader({ collapsed, onExpand, toggleLabel, onToggle }) {
    return (
        <div
            className={cn(
                'relative isolate flex h-[68px] shrink-0 items-center justify-between overflow-hidden bg-indigo-950 py-4',
                '[-webkit-app-region:drag] [.is-mac_&]:h-[88px] [.is-mac_&]:items-end',
                collapsed ? 'px-2' : 'px-5'
            )}
        >
            <div
                aria-hidden
                className="absolute -top-[171px] left-[170px] -z-10 size-[380px] rounded-full bg-indigo-700 opacity-55 blur-[40px]"
            />
            <div
                aria-hidden
                className="absolute top-[409px] -left-[110px] -z-10 size-[240px] rounded-full bg-indigo-600 opacity-40 blur-[28px]"
            />
            <div
                aria-hidden
                className="absolute top-[339px] left-[300px] -z-10 size-[120px] rounded-full bg-indigo-500 opacity-25 blur-[20px]"
            />

            {collapsed ? (
                <button
                    type="button"
                    aria-label="Expand sidebar"
                    onClick={onExpand}
                    className="mx-auto [-webkit-app-region:no-drag]"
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
                            className="flex size-7 shrink-0 items-center justify-center rounded-md text-white/70 transition-colors [-webkit-app-region:no-drag] hover:bg-white/10 hover:text-white"
                        >
                            <PanelLeftIcon strokeWidth={1.5} className="size-5" />
                        </button>
                    )}
                </>
            )}
        </div>
    );
}
