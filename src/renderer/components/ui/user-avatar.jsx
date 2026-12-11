import { Avatar, AvatarFallback, AvatarImage } from '@/renderer/components/ui/avatar';
import { cn, getInitials } from '@/renderer/lib/utils';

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
