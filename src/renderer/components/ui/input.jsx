import * as React from 'react';

import { cn } from '@/renderer/lib/utils';

function Input({ className, type, size = 'default', icon = null, iconTrailing = null, ...props }) {
    const inputElement = (
        <input
            type={type}
            data-slot="input"
            data-size={size}
            className={cn(
                'input',
                size === 'sm' && 'input-sm',
                icon && 'pl-9',
                iconTrailing && 'pr-9',
                !icon && !iconTrailing && className
            )}
            {...props}
        />
    );

    if (!icon && !iconTrailing) {
        return inputElement;
    }

    return (
        <div className={cn('relative', className)} data-slot="input-wrapper">
            {icon && (
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400 [&>svg]:size-4">
                    {icon}
                </span>
            )}
            {inputElement}
            {iconTrailing && (
                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 [&>svg]:size-4">
                    {iconTrailing}
                </span>
            )}
        </div>
    );
}

export { Input };
