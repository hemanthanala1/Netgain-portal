'use client'

import { Calendar, ExternalLink } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ERP_TIMEZONE, extractMeetingNotes, formatMeetingDate, formatMeetingTime } from '@/lib/date-format'
import { SectionErrorBanner, SectionLoadingState } from './section-feedback'

export interface ClientMeeting {
  id: string
  event_type?: string | null
  meeting_date?: string | null
  meeting_time?: string | null
  meeting_duration?: number | null
  timezone?: string | null
  status?: string | null
  meet_link?: string | null
  notes?: string | null
}

interface BookingIdentity {
  name?: string
  email?: string
  phone?: string
  company?: string
}

function buildCalBookingUrl(baseUrl: string, session: BookingIdentity | null): string {
  if (!baseUrl) return ''
  try {
    const url = new URL(baseUrl)
    if (session?.name) url.searchParams.set('name', String(session.name).trim())
    if (session?.email) url.searchParams.set('email', String(session.email).trim())
    if (session?.phone) url.searchParams.set('attendeePhoneNumber', String(session.phone).trim())
    if (session?.company) url.searchParams.set('metadata[company]', String(session.company).trim())
    return url.toString()
  } catch {
    return baseUrl
  }
}

export function MeetingsSection({ meetings, bookingUrl, session, loading, error, onRetry }: {
  meetings: ClientMeeting[]
  bookingUrl?: string
  session: BookingIdentity | null
  loading?: boolean
  error?: string | null
  onRetry?: () => void
}) {
  if (error) {
    return <SectionErrorBanner message={error} onRetry={onRetry} />
  }
  if (loading && meetings.length === 0) {
    return <SectionLoadingState label="Loading consultations & meetings..." />
  }
  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Consultations & Meetings</h1>
        <p className="text-xs text-muted-foreground mt-1">Review upcoming bookings, review recordings, or check details of completed milestones meetings.</p>
      </div>

      <Card className="bg-card border-border/80">
        <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-primary uppercase tracking-wider">Book a Meeting</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-xl">
              Schedule a call with the Netgain team through Cal.com. Any booking will sync back into both the client portal and the admin meetings board.
            </p>
          </div>
          {((bookingUrl || process.env.NEXT_PUBLIC_CAL_BOOKING_URL || '').trim()) ? (
            <a
              href={buildCalBookingUrl(
                bookingUrl || process.env.NEXT_PUBLIC_CAL_BOOKING_URL || '',
                session
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0"
            >
              <Button size="sm" className="h-9 font-semibold px-4 gap-1.5">
                Book via Cal.com <ExternalLink className="h-3.5 w-3.5" />
              </Button>
            </a>
          ) : (
            <Badge className="bg-slate-500/10 text-muted-foreground border border-slate-500/20 px-3 py-1.5">
              Cal.com booking link not configured
            </Badge>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4">
        {meetings.map((meet) => {
          const dateStr = formatMeetingDate(meet.meeting_date)
          const timeStr = formatMeetingTime(meet.meeting_time)
          const agendaNotes = extractMeetingNotes(meet.notes)
          const isUpcoming = meet.status === 'upcoming'
          return (
            <Card key={meet.id} className="bg-card border-border/80 p-5 text-xs text-foreground/90 relative overflow-hidden">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-foreground">{meet.event_type || 'Consultation Meeting'}</span>
                    <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full uppercase ${isUpcoming ? 'text-primary bg-primary/10' : 'text-muted-foreground bg-slate-500/10'}`}>{meet.status}</span>
                  </div>
                  <p className="text-muted-foreground font-medium">{dateStr}{timeStr ? ` at ${timeStr}` : ''} · {meet.meeting_duration || 30} mins</p>
                  <p className="text-[10px] text-muted-foreground">Timezone: {meet.timezone || ERP_TIMEZONE}</p>
                  {agendaNotes && <p className="text-muted-foreground mt-1.5 font-sans"><span className="font-semibold text-foreground/80">Agenda Notes:</span> {agendaNotes}</p>}
                </div>

                {isUpcoming && meet.meet_link && (
                  <a href={meet.meet_link} target="_blank" rel="noopener noreferrer" className="shrink-0">
                    <Button size="sm" className="h-8 font-semibold px-4 gap-1.5">Join Call <ExternalLink className="h-3.5 w-3.5" /></Button>
                  </a>
                )}
              </div>
            </Card>
          )
        })}
        {meetings.length === 0 && (
          <div className="text-center py-12 border border-dashed border-border bg-card/10 rounded-2xl">
            <Calendar className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
            <p className="text-sm font-semibold text-muted-foreground">No scheduled meetings</p>
            <p className="text-xs text-muted-foreground mt-1">Need to schedule a sync? Contact your Netgain account executive to schedule a call.</p>
          </div>
        )}
      </div>
    </div>
  )
}
