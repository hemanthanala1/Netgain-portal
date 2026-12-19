import { authenticateStaffRequest } from '@/lib/ads/server-guard'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { decrypt, encrypt } from '@/lib/crypto-helper'

let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (supabaseUrl && !supabaseUrl.startsWith('http://') && !supabaseUrl.startsWith('https://')) {
  supabaseUrl = `https://${supabaseUrl}.supabase.co`
}
const supabase = supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null

export async function POST(request: NextRequest) {
  const staffAccess = await authenticateStaffRequest(request, 'meetings:update')
  if (!staffAccess.user) return staffAccess.errorResponse!
  try {
    const authHeader = request.headers.get('authorization')
    const token = authHeader?.replace('Bearer ', '')

    if (!supabase || !token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const requested = body?.ids
    if (!Array.isArray(requested) || !requested.length || requested.some(id => typeof id !== 'string' || !id.trim())) {
      return NextResponse.json({ error: 'No valid meeting IDs provided' }, { status: 400 })
    }
    const ids = [...new Set<string>(requested)]

    // Fetch the meetings to check if they have calendar_event_id
    const { data: meetings, error: fetchError } = await supabase
      .from('meetings')
      .select('id, calendar_event_id')
      .in('id', ids)

    if (fetchError) {
      throw fetchError
    }

    const requiresCalendar = (eventId: string | null) => Boolean(eventId && !eventId.startsWith('mock_'))
    const meetingsWithCalendarIds = meetings.filter(m => requiresCalendar(m.calendar_event_id))
    const readyIds = meetings.filter(m => !requiresCalendar(m.calendar_event_id)).map(m => m.id)
    const calendarConfirmedIds: string[] = []
    
    // If there are meetings tied to Google Calendar, retrieve Google credentials
    if (meetingsWithCalendarIds.length > 0) {
      const { data: existingData } = await supabase
        .from('company_settings')
        .select('comm,id,updated_at')
        .order('updated_at',{ascending:false}).limit(1)
        .maybeSingle()

      const comm = existingData?.comm || {}
      const encryptedAccessToken = comm.googleAccessToken || ''
      const encryptedRefreshToken = comm.googleRefreshToken || ''

      if (encryptedAccessToken) {
        const accessToken = decrypt(encryptedAccessToken)
        const refreshToken = decrypt(encryptedRefreshToken)
        
        let currentAccessToken = accessToken
        if (refreshToken) {
          try {
            const client_id = process.env.GOOGLE_CLIENT_ID
            const client_secret = process.env.GOOGLE_CLIENT_SECRET
            const res = await fetch('https://oauth2.googleapis.com/token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({
                refresh_token: refreshToken,
                client_id: client_id || '',
                client_secret: client_secret || '',
                grant_type: 'refresh_token'
              })
            })
            const data = await res.json()
            if (res.ok && data.access_token) {
              currentAccessToken = data.access_token
              
              // Save new access token back to DB
              const updatedComm = {
                ...comm,
                googleAccessToken: encrypt(currentAccessToken),
                googleTokenExpiresAt: new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString()
              }
              await supabase
                .from('company_settings')
                .update({ comm: updatedComm })
                .eq('user_id', user.id)
            }
          } catch (err) {
            console.warn('Failed to refresh google token during cancellation:', err)
          }
        }

        // Cancel each Google Calendar event
        for (const meeting of meetingsWithCalendarIds) {
          try {
            const res = await fetch(
              `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(meeting.calendar_event_id)}?sendUpdates=all`,
              {
                method: 'DELETE',
                headers: { 
                  'Authorization': `Bearer ${currentAccessToken}`
                }
              }
            )
            if (res.ok || res.status === 410) {
              // Google returns 410 when this event has already been deleted.
              calendarConfirmedIds.push(meeting.id)
            }
            // 404 may mean this Google account cannot see the event, not that it was cancelled.
          } catch (err) {
            console.warn(`Error deleting event ${meeting.calendar_event_id} from Google Calendar:`, err)
          }
        }
      }
    }

    readyIds.push(...calendarConfirmedIds)
    const saved = readyIds.length
      ? await supabase.from('meetings').update({ status: 'cancelled' }).in('id', readyIds).select('id')
      : { data: [], error: null }
    const confirmedIds = saved.error ? [] : (saved.data || []).map(row => row.id)
    const confirmed = new Set(confirmedIds)
    const calendarConfirmed = new Set(calendarConfirmedIds)
    const foundIds = new Set(meetings.map(row => row.id))
    const failed = ids.filter(id => !confirmed.has(id))
    if (failed.length) {
      const unconfirmedCalendar = meetingsWithCalendarIds.some(row => !calendarConfirmed.has(row.id))
      const missing = failed.some(id => !foundIds.has(id))
      const saveFailure = readyIds.some(id => !confirmed.has(id))
      const message = [
        unconfirmedCalendar ? 'Google Calendar did not confirm cancellation for some meetings. Check the connection or the event, then retry.' : '',
        missing ? 'Some meetings could not be found.' : '',
        saveFailure ? 'The portal did not confirm all status changes. Refresh before retrying.' : '',
      ].filter(Boolean).join(' ')
      return NextResponse.json({ success: false, count: confirmedIds.length, confirmedIds, error: message },
        { status: saveFailure ? 503 : unconfirmedCalendar ? 502 : 404 })
    }
    return NextResponse.json({ success: true, count: confirmedIds.length, confirmedIds })
  } catch (err: any) {
    console.error('Cancel meetings error:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
