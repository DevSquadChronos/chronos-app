export default function AppShell({ rail, children, withTitleBarSpacer = false }) {
    return (
        <div className="flex h-screen w-full flex-col bg-background text-foreground">
            {withTitleBarSpacer && (
                <div className="h-9 bg-sidebar border-sidebar-border border-b w-full shrink-0 [-webkit-app-region:drag]" />
            )}

            <div className="flex min-h-0 flex-1">
                {rail}
                <div className="flex min-w-0 flex-1 flex-col">{children}</div>
            </div>
        </div>
    );
}
