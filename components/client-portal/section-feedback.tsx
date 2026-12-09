'use client'

import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function SectionLoadingState({ label = 'Loading section...' }: { label?: string }) {
  return (
    <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground" role="status" aria-live="polite">
      <Loader2 className="h-5 w-5 animate-spin text-primary" />
      <span>{label}</span>
    </div>
  )
}

export function SectionErrorBanner({
  message = 'This section could not be loaded.',
  onRetry,
}: {
  message?: string
  onRetry?: () => void
}) {
  return (
    <div role="alert" className="m-4 sm:m-6 rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <div className="flex items-center gap-2 text-foreground">
        <AlertTriangle className="h-4 w-4 text-destructive shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="h-8 text-xs gap-1.5">
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </Button>
      )}
    </div>
  )
}
