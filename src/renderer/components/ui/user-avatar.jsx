import { Avatar, AvatarFallback, AvatarImage } from '@/renderer/components/ui/avatar';
import { cn, getInitials } from '@/renderer/lib/utils';

/**
 * @typedef {{ name: string, avatar?: string | null }} AvatarUser
 * @param {{
 *   user: AvatarUser,
 *   size?: 'default' | 'sm' | 'lg',
 *   square?: boolean,
 *   className?: string,
 *   fallbackClassName?: string
 * }} props
 */
export default function UserAvatar({
    user,
    size = 'default',
    square = false,
    className,
    fallbackClassName
}) {
    return (
        <Avatar size={size} className={cn(square && 'rounded-lg', className)}>
            <AvatarImage src={user.avatar ?? undefined} alt={user.name} />
            <AvatarFallback className={cn(square && 'rounded-lg', fallbackClassName)}>
                {getInitials(user.name)}
            </AvatarFallback>
        </Avatar>
    );
}
