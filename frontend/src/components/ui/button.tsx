import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'group/btn relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium tracking-[-0.01em] transition-[transform,background-color,box-shadow,color,border-color] duration-300 ease-out-expo active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:transition-transform [&_svg]:duration-300',
  {
    variants: {
      variant: {
        default:
          'sheen bg-primary text-primary-foreground shadow-[0_1px_0_0_rgb(255_255_255/0.35)_inset,0_10px_30px_-10px_hsl(var(--primary)/0.7)] hover:-translate-y-0.5 hover:shadow-[0_1px_0_0_rgb(255_255_255/0.35)_inset,0_16px_40px_-10px_hsl(var(--primary)/0.85)]',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-secondary/70 hover:-translate-y-0.5',
        outline:
          'border border-border bg-background/40 backdrop-blur hover:-translate-y-0.5 hover:border-primary/50 hover:bg-secondary/60',
        ghost: 'text-muted-foreground hover:bg-secondary/80 hover:text-foreground',
        link: 'link-underline rounded-none px-0 text-primary',
      },
      size: {
        default: 'h-10 px-5',
        sm: 'h-8 px-3.5 text-[13px]',
        lg: 'h-12 px-7 text-[15px]',
        xl: 'h-14 px-8 text-base',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = 'Button';

// eslint-disable-next-line react-refresh/only-export-components
export { Button, buttonVariants };
