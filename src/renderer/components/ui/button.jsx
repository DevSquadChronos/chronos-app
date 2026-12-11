import * as React from 'react';
import { cva } from 'class-variance-authority';
import { Slot } from 'radix-ui';

import { cn } from '@/renderer/lib/utils';

const buttonVariants = cva(
    "inline-flex shrink-0 items-center justify-center rounded-md font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    {
        variants: {
            variant: {
                default: 'btn-primary',
                neutral: 'btn-neutral',
                danger: 'btn-danger',
                secondary: 'btn-secondary',
                'outline-neutral': 'btn-neutral btn-outline',
                outline: 'btn-primary btn-outline',
                ghost: 'btn-primary btn-ghost',
                link: 'btn-primary btn-link'
            },
            size: {
                default:
                    "gap-2 pl-[12px] pr-[14px] py-[12px] text-base leading-5 [&_svg:not([class*='size-'])]:size-5",
                xs: "gap-1.5 pl-[8px] pr-[10px] py-[8px] text-xs [&_svg:not([class*='size-'])]:size-4",
                sm: "gap-1.5 pl-[10px] pr-[12px] py-[9px] text-sm [&_svg:not([class*='size-'])]:size-[18px]",
                lg: "gap-2 pl-[14px] pr-[16px] py-[12px] text-base [&_svg:not([class*='size-'])]:size-6",
                icon: 'size-9',
                'icon-xs': "size-6 [&_svg:not([class*='size-'])]:size-3",
                'icon-sm': 'size-8',
                'icon-lg': 'size-10'
            },
            display: {
                block: 'w-full'
            }
        },
        defaultVariants: {
            variant: 'default',
            size: 'default'
        }
    }
);

function Button({ className, variant = 'default', size = 'default', asChild = false, ...props }) {
    const Comp = asChild ? Slot.Root : 'button';

    return (
        <Comp
            data-slot="button"
            data-variant={variant}
            data-size={size}
            className={cn(buttonVariants({ variant, size, className }))}
            {...props}
        />
    );
}

export { Button, buttonVariants };
