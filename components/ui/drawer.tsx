'use client'

import * as React from 'react'
import { Loader2 } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { ScrollArea } from '@/components/ui/scroll-area'
import { UnsavedChangesDialog } from '@/components/ui/dialog-variants'

interface DrawerProps {
  isOpen: boolean
  onClose: () => void
  title?: string
  description?: string
  children: React.ReactNode
  footer?: React.ReactNode
  widthClass?: string
  loading?: boolean
  hasUnsavedChanges?: boolean
}

const DRAWER_WIDTH_MAP: Record<string, string> = {
  'max-w-sm': 'sm:max-w-sm',
  'max-w-md': 'sm:max-w-md',
  'max-w-lg': 'sm:max-w-lg',
  'max-w-xl': 'sm:max-w-xl',
  'max-w-2xl': 'sm:max-w-2xl',
  'max-w-3xl': 'sm:max-w-3xl',
  'max-w-4xl': 'sm:max-w-4xl',
  'max-w-5xl': 'sm:max-w-5xl',
  'max-w-6xl': 'sm:max-w-6xl',
  'max-w-7xl': 'sm:max-w-7xl',
}

export function Drawer({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  widthClass = 'sm:max-w-xl',
  loading = false,
  hasUnsavedChanges = false,
}: DrawerProps) {
  const [confirmDiscardOpen, setConfirmDiscardOpen] = React.useState(false)

  const resolvedWidthClass = React.useMemo(
    () =>
      widthClass
        .split(/\s+/)
        .filter(Boolean)
        .map((cls) => DRAWER_WIDTH_MAP[cls] || cls)
        .join(' '),
    [widthClass]
  )

  const handleRequestClose = React.useCallback(() => {
    if (hasUnsavedChanges) {
      setConfirmDiscardOpen(true)
    } else {
      onClose()
    }
  }, [hasUnsavedChanges, onClose])

  return (
    <>
      <Sheet
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) handleRequestClose()
        }}
      >
        <SheetContent
          side="right"
          className={cn(
            'portal-editor-drawer w-full max-h-dvh overflow-hidden sm:max-w-none p-0 flex flex-col gap-0 border-l border-border bg-card text-foreground',
            resolvedWidthClass
          )}
        >
          {(title || description) && (
            <SheetHeader className="border-b border-border px-4 py-3 text-left sm:px-6 sm:py-4 shrink-0 space-y-1">
              {title && <SheetTitle className="text-base font-bold text-foreground pr-8">{title}</SheetTitle>}
              {description && <SheetDescription className="text-xs text-muted-foreground">{description}</SheetDescription>}
            </SheetHeader>
          )}

          <ScrollArea className="min-h-0 flex-1 [&_[data-radix-scroll-area-viewport]>div]:!block">
            <div className="p-4 sm:p-6 relative min-h-[160px] w-full min-w-0">
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="h-7 w-7 animate-spin text-primary" />
                </div>
              ) : (
                children
              )}
            </div>
          </ScrollArea>

          {footer && (
            <SheetFooter className="border-t border-border bg-card px-4 pt-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4 shrink-0">
              {footer}
            </SheetFooter>
          )}
        </SheetContent>
      </Sheet>

      <UnsavedChangesDialog
        isOpen={confirmDiscardOpen}
        title="Unsaved Changes"
        onClose={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setConfirmDiscardOpen(false)
          onClose()
        }}
      />
    </>
  )
}
