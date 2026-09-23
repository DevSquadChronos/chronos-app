import { cn } from '@/lib/utils';
import ProfileDropdown from './ProfileDropdown';

export default function SidebarFooter({
    email,
    name,
    avatar,
    dark,
    onToggleDark,
    onSignedOut,
    compact = false,
    onProfileMenuOpenChange,
    triggerRef
}) {
    return (
        <div className={cn('p-2 pb-4', compact && 'flex justify-center')}>
            <ProfileDropdown
                ref={triggerRef}
                email={email}
                name={name}
                avatar={avatar}
                dark={dark}
                onToggleDark={onToggleDark}
                onSignedOut={onSignedOut}
                compact={compact}
                onOpenChange={onProfileMenuOpenChange}
            />
        </div>
    );
}
