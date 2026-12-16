'use client'

import * as React from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from './dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './alert-dialog'
import { Button, buttonVariants } from './button'
import { CheckCircle2, AlertTriangle, AlertCircle, ShieldAlert, HelpCircle } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

interface BaseDialogProps {
  isOpen: boolean
  onClose: () => void
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  onConfirm?: () => void
  loading?: boolean
}

export function ConfirmationDialog({
  isOpen,
  onClose,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  loading = false,
}: BaseDialogProps) {
  return (
    <AlertDialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <HelpCircle className="h-5 w-5" />
            </div>
            <AlertDialogTitle>{title}</AlertDialogTitle>
          </div>
          {description && (
            <AlertDialogDescription className="mt-2 text-xs leading-relaxed">
              {description}
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-4">
          <AlertDialogCancel onClick={onClose} disabled={loading}>
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} disabled={loading}>
            {loading ? 'Processing...' : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function DeleteDialog({
  isOpen,
  onClose,
  title,
  description = 'This action cannot be undone. Are you sure you want to permanently delete this record?',
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  onConfirm,
  loading = false,
}: BaseDialogProps) {
  return (
    <AlertDialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <AlertDialogContent className="border-destructive/35">
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-destructive/10 text-destructive">
              <AlertCircle className="h-5 w-5" />
            </div>
            <AlertDialogTitle className="text-destructive font-bold">{title}</AlertDialogTitle>
          </div>
          {description && (
            <AlertDialogDescription className="mt-2 text-xs leading-relaxed">
              {description}
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-4">
          <AlertDialogCancel onClick={onClose} disabled={loading}>
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            className={cn(buttonVariants({ variant: 'destructive', size: 'sm' }))}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Deleting...' : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function SuccessDialog({
  isOpen,
  onClose,
  title,
  description,
  confirmLabel = 'Ok',
}: BaseDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader>
          <div className="flex flex-col items-center text-center space-y-3 py-4">
            <div className="p-3 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-10 w-10" />
            </div>
            <DialogTitle className="text-xl font-bold">{title}</DialogTitle>
            {description && <DialogDescription className="text-xs">{description}</DialogDescription>}
          </div>
        </DialogHeader>
        <DialogFooter className="sm:justify-center mt-2">
          <Button variant="default" size="sm" className="px-8" onClick={onClose}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ErrorDialog({
  isOpen,
  onClose,
  title,
  description,
  confirmLabel = 'Ok',
}: BaseDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="border-destructive/35">
        <DialogHeader>
          <div className="flex flex-col items-center text-center space-y-3 py-4">
            <div className="p-3 rounded-full bg-destructive/10 text-destructive">
              <AlertCircle className="h-10 w-10 text-destructive" />
            </div>
            <DialogTitle className="text-xl font-bold text-destructive">{title}</DialogTitle>
            {description && <DialogDescription className="text-xs">{description}</DialogDescription>}
          </div>
        </DialogHeader>
        <DialogFooter className="sm:justify-center mt-2">
          <Button variant="destructive" size="sm" className="px-8" onClick={onClose}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function WarningDialog({
  isOpen,
  onClose,
  title,
  description,
  confirmLabel = 'Proceed',
  cancelLabel = 'Cancel',
  onConfirm,
  loading = false,
}: BaseDialogProps) {
  return (
    <AlertDialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <AlertDialogContent className="border-amber-500/35">
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-500">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <AlertDialogTitle className="text-amber-500 font-bold">{title}</AlertDialogTitle>
          </div>
          {description && (
            <AlertDialogDescription className="mt-2 text-xs leading-relaxed">
              {description}
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-4">
          <AlertDialogCancel onClick={onClose} disabled={loading}>
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            className="bg-amber-800 hover:bg-amber-900 text-white"
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Processing...' : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function UnsavedChangesDialog({
  isOpen,
  onClose,
  title = 'Unsaved Changes',
  description = 'You have unsaved changes. Are you sure you want to discard your changes and close this window?',
  confirmLabel = 'Discard & Close',
  cancelLabel = 'Keep Editing',
  onConfirm,
  loading = false,
}: BaseDialogProps) {
  return (
    <AlertDialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <AlertDialogContent className="border-amber-500/35">
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-500">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <AlertDialogTitle className="text-amber-500 font-bold">{title}</AlertDialogTitle>
          </div>
          {description && (
            <AlertDialogDescription className="mt-2 text-xs leading-relaxed">
              {description}
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-4">
          <AlertDialogCancel onClick={onClose} disabled={loading}>
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            className={cn(buttonVariants({ variant: 'destructive', size: 'sm' }))}
            onClick={onConfirm}
            disabled={loading}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function PermissionDialog({
  isOpen,
  onClose,
  title = 'Access Denied',
  description = 'You do not have the required permissions to perform this action or view this resource. Contact your administrator if you believe this is an error.',
  confirmLabel = 'Go Back',
}: BaseDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="border-destructive/35">
        <DialogHeader>
          <div className="flex flex-col items-center text-center space-y-3 py-4">
            <div className="p-3 rounded-full bg-destructive/10 text-destructive">
              <ShieldAlert className="h-10 w-10 text-destructive" />
            </div>
            <DialogTitle className="text-xl font-bold text-destructive">{title}</DialogTitle>
            {description && <DialogDescription className="text-xs">{description}</DialogDescription>}
          </div>
        </DialogHeader>
        <DialogFooter className="sm:justify-center mt-2">
          <Button variant="outline" size="sm" className="px-8" onClick={onClose}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
