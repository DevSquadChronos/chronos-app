import { cn } from '@/renderer/lib/utils';
import ProfileDropdown from './ProfileDropdown';

export default function SidebarFooter({ compact = false, onProfileMenuOpenChange, triggerRef }) {
    return (
        <div className={cn('p-2 pb-4', compact && 'flex justify-center')}>
            <ProfileDropdown
                ref={triggerRef}
                compact={compact}
                onOpenChange={onProfileMenuOpenChange}
            />
        </div>
    );
}
