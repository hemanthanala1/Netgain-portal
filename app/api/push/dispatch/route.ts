import { NextRequest, NextResponse } from 'next/server'
import webpush from 'web-push'
import { supabaseAdmin } from '@/lib/ads/server-guard'
import { validCronAuthorization } from '@/lib/meeting-webhook-auth'
import { validPushEndpoint } from '@/lib/workflow-push'
export async function POST(request: NextRequest) {
  if (!validCronAuthorization(request.headers.get('authorization'), process.env.CRON_SECRET)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!supabaseAdmin || !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return NextResponse.json({ error: 'Push delivery is not configured; queue retained' }, { status: 503 })
  try {
    webpush.setVapidDetails(process.env.VAPID_EMAIL || 'mailto:admin@netgainstudio.com', process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY)
    const { data: jobs, error } = await supabaseAdmin.rpc('portal_claim_push')
    if (error) throw error
    let sent = 0, failed = 0
    await Promise.all((jobs || []).map(async (job: any) => {
      try {
        const { data: sub, error: lookupError } = await supabaseAdmin!.from('portal_push_subscriptions').select('*').eq('id', job.subscription_id).maybeSingle()
        if (lookupError) throw lookupError
        if (!sub) return
        let active = false
        if (sub.user_type === 'client') {
          const result = await supabaseAdmin!.from('client_accounts').select('id').eq('auth_user_id', sub.user_id).eq('client_id', sub.client_id).eq('status', 'active').limit(1)
          if (result.error) throw result.error
          active = Boolean(result.data?.length)
        } else {
          const { data, error } = await supabaseAdmin!.auth.admin.getUserById(sub.user_id)
          if (error) throw error
          const result = await supabaseAdmin!.from('team_members').select('id,status').eq('email', data.user.email || '').maybeSingle()
          const profile = await supabaseAdmin!.from('profiles').select('id').eq('id', sub.user_id).maybeSingle()
          if (result.error || profile.error) throw result.error || profile.error
          active = Boolean((result.data || profile.data) && (!result.data || result.data.status === 'active'))
        }
        if (!active || !validPushEndpoint(sub.subscription?.endpoint)) {
          await supabaseAdmin!.from('portal_push_subscriptions').delete().eq('id', sub.id)
          return
        }
        await webpush.sendNotification(sub.subscription, JSON.stringify(job.payload), { TTL: 3600, timeout: 10000 })
        const updated = await supabaseAdmin!.from('portal_push_queue').update({ sent_at: new Date().toISOString(), last_error: null }).eq('id', job.id).eq('lease_id', job.lease_id)
        if (updated.error) throw updated.error
        sent++
      } catch (error: any) {
        failed++
        if ([404,410].includes(error?.statusCode)) await supabaseAdmin!.from('portal_push_subscriptions').delete().eq('id', job.subscription_id)
        else await supabaseAdmin!.from('portal_push_queue').update({ last_error: 'Delivery failed', available_at: new Date(Date.now() + Math.min(3600, 30 * 2 ** job.attempts) * 1000).toISOString() }).eq('id', job.id).eq('lease_id', job.lease_id)
      }
    }))
    return NextResponse.json({ claimed: jobs?.length || 0, sent, failed })
  } catch { return NextResponse.json({ error: 'Unable to process notification queue' }, { status: 503 }) }
}
