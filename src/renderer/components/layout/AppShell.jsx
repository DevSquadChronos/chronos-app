import { cn } from '@/lib/utils';

export default function AppShell({ rail, children, mac = false }) {
    return (
        <div
            className={cn(
                'flex h-screen w-full flex-col bg-background text-foreground',
                mac && 'is-mac'
            )}
        >
            <div className="flex min-h-0 flex-1">
                {rail}
                <div className="flex min-w-0 flex-1 flex-col">{children}</div>
            </div>
        </div>
    );
}
