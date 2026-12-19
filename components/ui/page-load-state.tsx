import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export function PageLoadState({ label, failed = false, onRetry }: {
  label: string
  failed?: boolean
  onRetry?: () => void
}) {
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
      {failed ? (
        <p role="alert" className="text-sm text-destructive">Couldn’t load {label}. Please try again.</p>
      ) : (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> Loading {label}…
        </p>
      )}
      {failed && onRetry && <Button type="button" size="sm" variant="outline" onClick={onRetry}>Retry</Button>}
    </Card>
  )
}
