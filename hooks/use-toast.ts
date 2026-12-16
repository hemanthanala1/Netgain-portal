'use client'

import * as React from 'react'
import { toast as sonnerToast } from 'sonner'

import {
  AlertTriangle, Bell, Calendar, CheckCircle2, Clock, CreditCard, FileText,
  Lock, RefreshCw, Send, Sparkles, Trash2, XCircle, type PortalIcon,
} from '@/components/ui/icons'

// Older messages carry a status symbol in the title. Render it only once.
const toastIcons = new Map<string, PortalIcon>([
  ['✅', CheckCircle2], ['📅', Calendar], ['🔄', RefreshCw], ['🚀', Send],
  ['🔒', Lock], ['🗑️', Trash2], ['⏳', Clock], ['⚠️', AlertTriangle],
  ['❌', XCircle], ['🔔', Bell], ['🎉', Sparkles], ['📄', FileText], ['💳', CreditCard],
])

function toastContent(title: React.ReactNode, description: React.ReactNode) {
  const prefix = typeof title === 'string' ? title.split(' ', 1)[0] : ''
  const Icon = toastIcons.get(prefix)
  if (Icon && typeof title === 'string' && title.length > prefix.length) {
    return { message: title.slice(prefix.length + 1), icon: React.createElement(Icon, { size: 18 }) }
  }
  return { message: title ?? description ?? '', icon: undefined }
}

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
  const { message, icon } = toastContent(title, description)
  const options: Parameters<typeof sonnerToast>[1] = {
    description: title && description ? description : undefined,
    duration,
    icon: icon ?? (variant === 'destructive' ? React.createElement(XCircle, { size: 18 }) :
      variant === 'success' ? React.createElement(CheckCircle2, { size: 18 }) : undefined),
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
    const nextMsg = toastContent(next.title, next.description)
    sonnerToast(nextMsg.message, {
      icon: nextMsg.icon,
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
