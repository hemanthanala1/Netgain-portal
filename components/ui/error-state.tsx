'use client'

import * as React from 'react'
import { AlertCircle, RotateCcw, Home, HelpCircle } from '@/components/ui/icons'
import { Button } from './button'
import { Alert, AlertDescription, AlertTitle } from './alert'
import Link from 'next/link'

interface ErrorStateProps {
  title?: string
  description?: string
  onRetry?: () => void
  retryLabel?: string
  showHome?: boolean
  showSupport?: boolean
}

export function ErrorState({
  title = 'An error occurred',
  description = 'There was a problem loading this section or communicating with our servers.',
  onRetry,
  retryLabel = 'Retry Request',
  showHome = true,
  showSupport = true,
}: ErrorStateProps) {
  return (
    <Alert
      variant="destructive"
      className="flex flex-col items-center justify-center text-center p-8 rounded-xl border-destructive/25 bg-destructive/5 min-h-[280px] [&>svg]:static [&>svg~*]:pl-0"
    >
      <div className="p-3.5 rounded-full bg-destructive/10 text-destructive mb-3 border border-destructive/20">
        <AlertCircle className="h-7 w-7" />
      </div>
      <AlertTitle className="text-base font-semibold text-destructive">{title}</AlertTitle>
      <AlertDescription className="text-xs text-muted-foreground mt-1.5 max-w-md leading-relaxed">
        {description}
      </AlertDescription>

      <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
        {onRetry && (
          <Button variant="default" size="sm" onClick={onRetry} className="gap-1.5">
            <RotateCcw className="h-3.5 w-3.5" />
            {retryLabel}
          </Button>
        )}
        {showHome && (
          <Button variant="outline" size="sm" asChild className="gap-1.5">
            <Link href="/dashboard">
              <Home className="h-3.5 w-3.5" />
              Return Home
            </Link>
          </Button>
        )}
        {showSupport && (
          <Button variant="ghost" size="sm" asChild className="gap-1.5 text-xs text-muted-foreground hover:text-foreground">
            <Link href="/support">
              <HelpCircle className="h-3.5 w-3.5" />
              Support
            </Link>
          </Button>
        )}
      </div>
    </Alert>
  )
}
