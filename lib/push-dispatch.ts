import webpush from 'web-push'
import { supabaseAdmin } from '@/lib/ads/server-guard'
import { validPushEndpoint } from '@/lib/workflow-push'

export interface PushDispatchResult {
  configured: boolean
  claimed: number
  sent: number
  failed: number
}

/**
 * Claims and delivers pending push jobs from `portal_push_queue` immediately.
 * Safe to call inside `after()` after workflow mutations; returns gracefully if
 * VAPID keys or Supabase admin credentials are unavailable.
 */
export async function dispatchPendingPushJobs(): Promise<PushDispatchResult> {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  if (!supabaseAdmin || !publicKey || !privateKey) {
    return { configured: false, claimed: 0, sent: 0, failed: 0 }
  }

  webpush.setVapidDetails(
    process.env.VAPID_EMAIL || 'mailto:admin@netgainstudio.com',
    publicKey,
    privateKey
  )

  const { data: jobs, error } = await supabaseAdmin.rpc('portal_claim_push')
  if (error) throw error

  let sent = 0
  let failed = 0

  await Promise.all((jobs || []).map(async (job: any) => {
    try {
      const { data: sub, error: lookupError } = await supabaseAdmin!
        .from('portal_push_subscriptions')
        .select('*')
        .eq('id', job.subscription_id)
        .maybeSingle()

      if (lookupError) throw lookupError
      if (!sub) return

      let active = false
      if (sub.user_type === 'client') {
        const result = await supabaseAdmin!
          .from('client_accounts')
          .select('id')
          .eq('auth_user_id', sub.user_id)
          .eq('client_id', sub.client_id)
          .eq('status', 'active')
          .limit(1)
        if (result.error) throw result.error
        active = Boolean(result.data?.length)
      } else {
        const { data, error: userErr } = await supabaseAdmin!.auth.admin.getUserById(sub.user_id)
        if (userErr) throw userErr
        const result = await supabaseAdmin!
          .from('team_members')
          .select('id,status')
          .eq('email', data.user.email || '')
          .maybeSingle()
        const profile = await supabaseAdmin!
          .from('profiles')
          .select('id')
          .eq('id', sub.user_id)
          .maybeSingle()
        if (result.error || profile.error) throw result.error || profile.error
        active = Boolean((result.data || profile.data) && (!result.data || result.data.status === 'active'))
      }

      if (!active || !validPushEndpoint(sub.subscription?.endpoint)) {
        await supabaseAdmin!.from('portal_push_subscriptions').delete().eq('id', sub.id)
        return
      }

      await webpush.sendNotification(sub.subscription, JSON.stringify(job.payload), {
        TTL: 3600,
        timeout: 10000,
      })

      const updated = await supabaseAdmin!
        .from('portal_push_queue')
        .update({ sent_at: new Date().toISOString(), last_error: null })
        .eq('id', job.id)
        .eq('lease_id', job.lease_id)

      if (updated.error) throw updated.error
      sent++
    } catch (err: any) {
      failed++
      if ([404, 410].includes(err?.statusCode)) {
        await supabaseAdmin!.from('portal_push_subscriptions').delete().eq('id', job.subscription_id)
      } else {
        await supabaseAdmin!
          .from('portal_push_queue')
          .update({
            last_error: 'Delivery failed',
            available_at: new Date(Date.now() + Math.min(3600, 30 * 2 ** job.attempts) * 1000).toISOString(),
          })
          .eq('id', job.id)
          .eq('lease_id', job.lease_id)
      }
    }
  }))

  return { configured: true, claimed: jobs?.length || 0, sent, failed }
}
