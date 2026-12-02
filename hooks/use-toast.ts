'use client'

import * as React from 'react'
import { toast as sonnerToast } from 'sonner'

type ToastActionElement = React.ReactElement

export type ToasterToast = {
  id?: string
  title?: React.ReactNode
  description?: React.ReactNode
  action?: ToastActionElement
  variant?: 'default' | 'destructive' | 'success'
  duration?: number
}

function toast({ title, description, variant = 'default', duration }: ToasterToast) {
  const message = title ?? description ?? ''
  const options: Parameters<typeof sonnerToast>[1] = {
    description: title && description ? description : undefined,
    duration,
  }

  let id: string | number
  if (variant === 'destructive') {
    id = sonnerToast.error(message, options)
  } else if (variant === 'success') {
    id = sonnerToast.success(message, options)
  } else {
    id = sonnerToast(message, options)
  }

  const dismiss = () => sonnerToast.dismiss(id)
  const update = (next: ToasterToast) => {
    const nextMsg = next.title ?? next.description ?? ''
    sonnerToast(nextMsg, {
      id,
      description: next.title && next.description ? next.description : undefined,
    })
  }

  return { id: String(id), dismiss, update }
}

function useToast() {
  return {
    toasts: [] as ToasterToast[],
    toast,
    dismiss: (toastId?: string) => sonnerToast.dismiss(toastId),
  }
}

export { useToast, toast }
