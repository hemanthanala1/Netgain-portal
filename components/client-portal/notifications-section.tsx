'use client'

import { Bell } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { formatDate } from '@/lib/utils'
import type { ClientDoc, ClientNotification } from './types'
import { SectionErrorBanner, SectionLoadingState } from './section-feedback'

interface NotificationsSectionProps {
  notifications: ClientNotification[]
  docs: ClientDoc[]
  onMarkRead: (id: string) => Promise<void>
  onMarkAllRead: () => Promise<void>
  onOpenDocument: (doc: ClientDoc) => void
  onOpenRequest: (ticket: ClientNotification) => void
  loading?: boolean
  error?: string | null
  onRetry?: () => void
}

export function NotificationsSection({ notifications, docs, onMarkRead, onMarkAllRead, onOpenDocument, onOpenRequest, loading, error, onRetry }: NotificationsSectionProps) {
  if (error) {
    return <SectionErrorBanner message={error} onRetry={onRetry} />
  }
  if (loading && notifications.length === 0) {
    return <SectionLoadingState label="Loading notifications..." />
  }
  return (
    <div className="p-4 sm:p-6 lg:px-8 space-y-6 max-w-3xl">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="workspace-title">Client Notifications</h1>
          <p className="text-xs text-muted-foreground mt-1">Receive live system logs, publication schedules, and signature confirmations.</p>
        </div>
        {notifications.some(n => !n.is_read) && (
          <Button variant="outline" size="sm" onClick={onMarkAllRead} className="text-xs h-8 shrink-0">
            Mark all read
          </Button>
        )}
      </div>

      <Card className="bg-card border-border/80">
        <CardContent className="p-0 divide-y divide-border">
          {notifications.map(notif => {
            const matches = docs.filter(doc => notif.message === `Update for document ${doc.docId || doc.id}`)
            const linkedDoc = matches.length === 1 ? matches[0] : null
            return (
            <div
              key={notif.id}
              className={`relative p-4 flex gap-4 items-start transition-colors ${!notif.is_read ? 'bg-primary/5 hover:bg-accent/20' : ''}`}
            >
              {!notif.is_read && (
                <Button type="button" variant="ghost" aria-label={`Mark ${notif.title} as read`} onClick={() => onMarkRead(notif.id)} className="absolute inset-0 z-10 h-full w-full rounded-none p-0 opacity-0 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="sr-only">Mark {notif.title} as read</span>
                </Button>
              )}
              <div className={`p-2 rounded-lg mt-0.5 shrink-0 border ${notif.is_read ? 'bg-muted/50 border-border text-muted-foreground' : 'bg-primary/10 border-primary/20 text-primary dark:text-orchid'}`}>
                <Bell className="h-4 w-4" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className={`text-xs font-semibold ${notif.is_read ? 'text-foreground/90' : 'text-foreground'}`}>{notif.title}</p>
                  {!notif.is_read && <span className="h-2 w-2 rounded-full bg-primary shrink-0" />}
                </div>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed whitespace-pre-line">{notif.type === 'support' && notif.reply || notif.message}</p>
                {notif.type === 'support' && <Button size="sm" variant="link" className="relative z-20 px-0" onClick={() => onOpenRequest(notif)}>Open request</Button>}
                {linkedDoc && <Button size="sm" variant="link" className="relative z-20 px-0" onClick={() => { if (!notif.is_read) onMarkRead(notif.id); onOpenDocument(linkedDoc) }}>Open document</Button>}
                <p className="text-[10px] text-muted-foreground mt-2 font-sans tabular-nums-lining">{formatDate(notif.created_at)}</p>
              </div>
            </div>
          )})}
          {notifications.length === 0 && (
            <div className="p-12 text-center text-muted-foreground text-xs">
              No notifications received.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
