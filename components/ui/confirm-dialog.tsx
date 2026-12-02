'use client'

import * as React from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface ConfirmOptions {
  title?: string
  description: string
  confirmLabel?: string
  confirmText?: string
  cancelLabel?: string
  destructive?: boolean
  variant?: 'default' | 'destructive'
}

export function useConfirmDialog() {
  const [state, setState] = React.useState<(ConfirmOptions & { open: boolean }) | null>(null)
  const resolverRef = React.useRef<((confirmed: boolean) => void) | null>(null)

  const confirm = React.useCallback((options: ConfirmOptions | string): Promise<boolean> => {
    const normalized: ConfirmOptions =
      typeof options === 'string' ? { description: options } : options

    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve
      setState({
        open: true,
        title: normalized.title || 'Confirm Action',
        description: normalized.description,
        confirmLabel: normalized.confirmLabel || normalized.confirmText || 'Confirm',
        cancelLabel: normalized.cancelLabel || 'Cancel',
        destructive: normalized.variant ? normalized.variant === 'destructive' : (normalized.destructive ?? true),
      })
    })
  }, [])

  const handleClose = React.useCallback((confirmed: boolean) => {
    setState((prev) => (prev ? { ...prev, open: false } : null))
    resolverRef.current?.(confirmed)
    resolverRef.current = null
  }, [])

  const ConfirmDialog = React.useCallback(() => {
    if (!state) return null
    return (
      <AlertDialog
        open={state.open}
        onOpenChange={(open) => {
          if (!open) handleClose(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{state.title}</AlertDialogTitle>
            <AlertDialogDescription>{state.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => handleClose(false)}>
              {state.cancelLabel}
            </AlertDialogCancel>
            <AlertDialogAction
              className={cn(
                state.destructive &&
                  buttonVariants({ variant: 'destructive' })
              )}
              onClick={() => handleClose(true)}
            >
              {state.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    )
  }, [state, handleClose])

  return { confirm, ConfirmDialog }
}
