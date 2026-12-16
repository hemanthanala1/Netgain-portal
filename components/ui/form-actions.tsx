import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

// Preserve source order. Equal, touch-sized controls on phones; natural,
// right-aligned controls on wider screens. Long labels can wrap safely.
export function FormActions({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div className={cn('portal-form-actions flex min-w-0 flex-wrap items-stretch justify-end gap-2', className)}
      {...props} />
  )
}
