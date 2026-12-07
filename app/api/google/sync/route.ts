import { authenticateStaffRequest } from '@/lib/ads/server-guard'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { decrypt, encrypt } from '@/lib/crypto-helper'
import { loadWorkspaceCommSettings } from '@/lib/comm-settings'

let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (supabaseUrl && !supabaseUrl.startsWith('http://') && !supabaseUrl.startsWith('https://')) {
  supabaseUrl = `https://${supabaseUrl}.supabase.co`
}
const supabase = supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null

// Mock meetings data
const MOCK_EVENTS = [
  {
    calendar_event_id: 'gcal_event_1',
    event_type: 'Discovery Call',
    client_name: 'Jane Cooper',
    client_email: 'jane.cooper@example.com',
    client_phone: '+1 (555) 234-5678',
    meeting_date: new Date(Date.now() + 1 * 24 * 3600 * 1000).toISOString().split('T')[0], // Tomorrow
    meeting_time: '10:00:00',
    meeting_duration: 30,
    status: 'upcoming',
    meet_link: 'https://meet.google.com/abc-defg-hij',
    timezone: 'Asia/Kolkata',
    notes: 'Initial discovery call to understand their custom software requirements and timeline.'
  },
  {
    calendar_event_id: 'gcal_event_2',
    event_type: 'Project Kickoff',
    client_name: 'Alex Rivera',
    client_email: 'alex.rivera@designco.com',
    client_phone: '+1 (555) 987-6543',
    meeting_date: new Date().toISOString().split('T')[0], // Today
    meeting_time: '14:30:00',
    meeting_duration: 45,
    status: 'upcoming',
    meet_link: 'https://meet.google.com/klm-nopq-rst',
    timezone: 'Asia/Kolkata',
    notes: 'Kickoff meeting for the new ERP Design system project. Walkthrough wireframes.'
  },
  {
    calendar_event_id: 'gcal_event_3',
    event_type: 'Agreement Review',
    client_name: 'Sarah Jenkins',
    client_email: 'sjenkins@techcorp.io',
    client_phone: '+91 98765 43210',
    meeting_date: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString().split('T')[0], // 2 days ago
    meeting_time: '11:00:00',
    meeting_duration: 60,
    status: 'completed',
    meet_link: 'https://meet.google.com/uvw-xyz1-234',
    timezone: 'Asia/Kolkata',
    notes: 'Review contract terms, payment schedules, and SOW clauses.'
  },
  {
    calendar_event_id: 'gcal_event_4',
    event_type: 'Sales Proposal',
    client_name: 'Marcus Brody',
    client_email: 'mbrody@museum.org',
    client_phone: '',
    meeting_date: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString().split('T')[0], // 5 days from now
    meeting_time: '16:00:00',
    meeting_duration: 30,
    status: 'rescheduled',
    meet_link: 'https://meet.google.com/aaa-bbbb-ccc',
    timezone: 'Asia/Kolkata',
    notes: 'Presenting the custom CRM proposal and retainer pricing.'
  }
]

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

    // Retrieve google credentials (user row -> workspace fallback -> local fallback)
    const comm = await loadWorkspaceCommSettings(supabase, user.id)
    const encryptedAccessToken = comm.googleAccessToken || ''
    const encryptedRefreshToken = comm.googleRefreshToken || ''

    if (!encryptedAccessToken) {
      return NextResponse.json({ error: 'Google Calendar not connected' }, { status: 400 })
    }

    const accessToken = decrypt(encryptedAccessToken)
    const refreshToken = decrypt(encryptedRefreshToken)

    const isMock = accessToken.startsWith('mock_') || refreshToken.startsWith('mock_') || !process.env.GOOGLE_CLIENT_ID

    if (isMock) {
      console.log('[MOCK SYNC] Seeding mock meetings into Database...')
      // Upsert mock meetings into database
      for (const event of MOCK_EVENTS) {
        const { error } = await supabase
          .from('meetings')
          .upsert(event, { onConflict: 'calendar_event_id' })
        
        if (error) {
          console.error('[MOCK SYNC] Upsert failed for event', event.calendar_event_id, error.message)
        }
      }

      return NextResponse.json({ success: true, count: MOCK_EVENTS.length, source: 'mock' })
    }

    // Real Flow: Refresh access token if possible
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
        console.warn('Failed to refresh google token, attempting sync with current token:', err)
      }
    }

    // Fetch primary calendar events from Google API (last 30 days and next 60 days)
    const timeMin = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString()
    const timeMax = new Date(Date.now() + 60 * 24 * 3600 * 1000).toISOString()

    const eventsRes = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&singleEvents=true&orderBy=startTime`,
      {
        headers: { Authorization: `Bearer ${currentAccessToken}` }
      }
    )

    if (!eventsRes.ok) {
      const err = await eventsRes.json().catch(() => ({}))
      throw new Error(err.error?.message || 'Google API fetch failed')
    }

    const eventsData = await eventsRes.json()
    const items = eventsData.items || []
    let syncCount = 0

    for (const item of items) {
      // Map attendees to find the first client (non-organizer/guest)
      const attendees = item.attendees || []
      const client = attendees.find((a: any) => !a.organizer) || attendees[0] || {}
      
      const start = item.start?.dateTime || item.start?.date || ''
      if (!start) continue

      const startDate = new Date(start)
      const endDate = item.end?.dateTime || item.end?.date ? new Date(item.end.dateTime || item.end.date) : startDate
      const durationMinutes = Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60)) || 30

      let dateStr = ''
      let timeStr = '00:00:00'

      if (start.includes('T')) {
        const eventTimezone = item.start?.timeZone || 'Asia/Kolkata'
        dateStr = new Intl.DateTimeFormat('en-CA', { timeZone: eventTimezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(startDate)
        timeStr = new Intl.DateTimeFormat('en-GB', { timeZone: eventTimezone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(startDate)
      } else {
        dateStr = start
      }

      // Clean/determine status
      let status = 'upcoming'
      if (item.status === 'cancelled') {
        status = 'cancelled'
      } else if (new Date().getTime() > endDate.getTime()) {
        status = 'completed'
      }

      // Try to find an existing meeting to merge and avoid duplicates
      let existingMeeting = null
      let duplicateIdToDelete = null

      const { data: byEventId } = await supabase
        .from('meetings')
        .select('id, client_phone, cal_booking_uid, status')
        .eq('calendar_event_id', item.id)
        .maybeSingle()

      const { data: byEmailAndTime } = await supabase
        .from('meetings')
        .select('id, client_phone, cal_booking_uid, status')
        .eq('client_email', client.email || 'guest@example.com')
        .eq('meeting_date', dateStr)
        .eq('meeting_time', timeStr)
        .maybeSingle()

      if (byEventId && byEmailAndTime) {
        if (byEventId.id === byEmailAndTime.id) {
          existingMeeting = byEventId
        } else {
          // Different rows! This is a duplicate.
          // We prefer the one with cal_booking_uid (usually from Cal.com webhook),
          // or default to byEmailAndTime.
          if (byEmailAndTime.cal_booking_uid) {
            existingMeeting = byEmailAndTime
            duplicateIdToDelete = byEventId.id
          } else {
            existingMeeting = byEventId
            duplicateIdToDelete = byEmailAndTime.id
          }
        }
      } else if (byEventId) {
        existingMeeting = byEventId
      } else if (byEmailAndTime) {
        existingMeeting = byEmailAndTime
      }

      if (duplicateIdToDelete && existingMeeting) {
        // Move any communication logs to the one we keep
        await supabase
          .from('communication_logs')
          .update({ meeting_id: existingMeeting.id })
          .eq('meeting_id', duplicateIdToDelete)

        // Delete the duplicate row
        await supabase
          .from('meetings')
          .delete()
          .eq('id', duplicateIdToDelete)
      }

      let clientPhone = ''
      let calBookingUid = ''
      let mergedStatus = status

      if (byEventId && byEmailAndTime) {
        clientPhone = byEventId.client_phone || byEmailAndTime.client_phone || ''
        calBookingUid = byEventId.cal_booking_uid || byEmailAndTime.cal_booking_uid || ''
        if (byEventId.status === 'cancelled' || byEventId.status === 'no_show') {
          mergedStatus = byEventId.status
        } else if (byEmailAndTime.status === 'cancelled' || byEmailAndTime.status === 'no_show') {
          mergedStatus = byEmailAndTime.status
        }
      } else if (existingMeeting) {
        clientPhone = existingMeeting.client_phone || ''
        calBookingUid = existingMeeting.cal_booking_uid || ''
        if (existingMeeting.status === 'cancelled' || existingMeeting.status === 'no_show') {
          mergedStatus = existingMeeting.status
        }
      }

      if (!clientPhone && item.description) {
        const phoneMatch = item.description.match(/(?:Phone|Mobile|Contact|Tel|Number):\s*([+\d\s-()]{10,18})/i)
        if (phoneMatch) {
          clientPhone = phoneMatch[1].trim()
        }
      }

      const meetingData: any = {
        calendar_event_id: item.id,
        event_type: item.summary || 'Google Meet',
        client_name: client.displayName || client.email?.split('@')[0] || 'Google Calendar Guest',
        client_email: client.email || 'guest@example.com',
        client_phone: clientPhone,
        meeting_date: dateStr,
        meeting_time: timeStr,
        meeting_duration: durationMinutes,
        status: mergedStatus,
        meet_link: item.hangoutLink || item.location || '',
        timezone: item.start?.timeZone || 'UTC',
        notes: item.description || ''
      }

      if (existingMeeting) {
        meetingData.id = existingMeeting.id
      }
      if (calBookingUid) {
        meetingData.cal_booking_uid = calBookingUid
      }

      const { error } = await supabase
        .from('meetings')
        .upsert(meetingData, { onConflict: 'id' })

      if (!error) syncCount++
    }

    return NextResponse.json({ success: true, count: syncCount, source: 'google' })
  } catch (err: any) {
    console.error('Google Calendar sync error:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
