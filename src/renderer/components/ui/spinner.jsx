import { Loader2Icon } from 'lucide-react';

import { cn } from '@/renderer/lib/utils';

function Spinner({ className, ...props }) {
    return (
        <Loader2Icon
            data-slot="spinner"
            className={cn('size-4 animate-spin', className)}
            {...props}
        />
    );
}

export { Spinner };
