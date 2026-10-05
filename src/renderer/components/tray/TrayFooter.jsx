import TrayMenuItem from './TrayMenuItem';

const FOOTER_ITEM = 'text-foreground';

export default function TrayFooter({ signedIn, separated = true, actions }) {
    return (
        <>
            {separated && (
                <div role="separator" className="relative h-0">
                    <div className="absolute inset-x-0 -top-px h-px bg-slate-200 dark:bg-border" />
                </div>
            )}
            <div className="flex flex-col gap-1">
                {signedIn && (
                    <TrayMenuItem className={FOOTER_ITEM} onClick={actions.signOut}>
                        Sign out
                    </TrayMenuItem>
                )}
                <TrayMenuItem className={FOOTER_ITEM} onClick={actions.quit}>
                    Quit
                </TrayMenuItem>
            </div>
        </>
    );
}
