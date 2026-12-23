import type { ComponentProps } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'

// shadcn/ui Button on ZipLnk tokens: pills, never under 44px. `mark` is for dark panels, `white` for the blue one.
export const buttonVariants = cva(
  'inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 font-bold transition-[background-color,color,border-color,transform] duration-150 active:scale-[0.97] disabled:cursor-progress disabled:opacity-60 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-link text-surface hover:bg-visited',
        mark: 'bg-mark text-on-mark hover:bg-white',
        white: 'bg-white text-flood hover:bg-mark',
        night: 'bg-on-mark text-white hover:bg-flood-visited',
        outline: 'border-[1.5px] border-line text-ink hover:border-ink',
        ghost: 'text-ink hover:bg-line',
        danger: 'bg-error text-surface hover:bg-ink',
      },
      size: {
        default: '',
        lg: 'h-13 px-7 text-lg',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button'
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />
}
