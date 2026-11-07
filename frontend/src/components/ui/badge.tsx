import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'

// shadcn/ui Badge on ZipLnk tokens: mono 11px, radius 4. `live` carries the pulsing node.
const badgeVariants = cva('inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-[4px] px-2 font-mono text-[11px]', {
  variants: {
    variant: {
      default: 'bg-ink text-bg',
      secondary: 'bg-field text-muted',
      outline: 'border border-line-strong text-muted',
      live: 'border border-live/40 bg-live/10 text-live',
    },
  },
  defaultVariants: { variant: 'default' },
})

export function Badge({ className, variant, children, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props}>
      {variant === 'live' && (
        <span className="relative flex size-1.5" aria-hidden="true">
          <span className="absolute inset-0 rounded-full bg-live motion-safe:animate-[neon_1.8s_cubic-bezier(0,0,0.2,1)_infinite]" />
          <span className="relative size-1.5 rounded-full bg-live" />
        </span>
      )}
      {children}
    </span>
  )
}
