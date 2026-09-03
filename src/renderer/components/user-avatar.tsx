import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useInitials } from '@/hooks/use-initials';
import { cn } from '@/lib/utils';

type AvatarUser = {
    name: string;
    avatar?: string | null;
};

type Props = {
    readonly user: AvatarUser;
    readonly size?: 'default' | 'sm' | 'lg';
    readonly square?: boolean;
    readonly className?: string;
    readonly fallbackClassName?: string;
};

export default function UserAvatar({
    user,
    size = 'default',
    square = false,
    className,
    fallbackClassName
}: Props) {
    const getInitials = useInitials();

    return (
        <Avatar size={size} className={cn(square && 'rounded-lg', className)}>
            <AvatarImage src={user.avatar ?? undefined} alt={user.name} />
            <AvatarFallback className={cn(square && 'rounded-lg', fallbackClassName)}>
                {getInitials(user.name)}
            </AvatarFallback>
        </Avatar>
    );
}
